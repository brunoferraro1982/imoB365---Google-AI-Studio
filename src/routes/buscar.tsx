import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { formatBRL, FINALIDADE_LABEL, TIPO_LABEL } from "@/lib/format";
import { urlFotoPublica, useFotosPublicas } from "@/lib/fotosPublicas";
import {
  MapPin,
  Bed,
  Bath,
  Maximize2,
  Map as MapIcon,
  List,
  BookmarkPlus,
  Sparkles,
  Bot,
  Send,
  MessageSquare,
  X,
  Loader2,
} from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/site-layout";
import { useServerFn } from "@tanstack/react-start";
import { salvarBusca } from "@/lib/buscas-salvas.functions";
import { interpretarBuscaConversacional } from "@/lib/ai.functions";
import { BUSCA_IA_STORAGE_KEY } from "@/lib/buscaIa";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { FavoritoButton } from "@/components/FavoritoButton";
import { CompararCheckbox, CompararBar } from "@/components/CompararSelector";

const MapaImoveis = lazy(() => import("@/components/MapaImoveis"));

/** Resultados por página da busca (paginação feita no banco). */
const PAGE_SIZE = 24;

/** Colunas do card de resultado — só a capa da galeria, nada além do que a tela mostra. */
const SELECT_CARD =
  "id,slug,titulo,finalidade,tipo,preco,quartos,banheiros,vagas,area_util,endereco_cidade,endereco_uf,endereco_bairro,latitude,longitude,aceita_financiamento,aceita_permuta,suites,imovel_fotos(storage_path,capa,ordem)";

type SearchParams = {
  q?: string;
  finalidade?: "todos" | "venda" | "aluguel" | "temporada";
  tipo?: string;
  bairro?: string;
  quartos?: string;
  banheiros?: string;
  vagas?: string;
  areaMin?: string;
  precoMin?: string;
  precoMax?: string;
  /** Características separadas por vírgula (ex.: vindas da busca por IA da home) */
  caracteristicas?: string;
};

// Opções de características do filtro avançado — a IA devolve em minúsculas
// e sem acento às vezes ("piscina", "salao de festas"); casamos com estas.
const CARACTERISTICAS_OPCOES = [
  "Piscina",
  "Academia",
  "Churrasqueira",
  "Varanda",
  "Mobiliado",
  "Ar condicionado",
  "Portaria 24h",
  "Elevador",
  "Salão de festas",
  "Vaga demarcada",
];

const normCaract = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** Troca o termo da IA pela opção canônica do filtro quando houver correspondência. */
function canonicalizarCaracteristica(v: string): string {
  const n = normCaract(v);
  return CARACTERISTICAS_OPCOES.find((o) => normCaract(o) === n || n.includes(normCaract(o))) ?? v;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export const Route = createFileRoute("/buscar")({
  validateSearch: (raw: Record<string, unknown>): SearchParams => {
    const fin = str(raw.finalidade);
    return {
      q: str(raw.q),
      finalidade: (["venda", "aluguel", "temporada"].includes(fin)
        ? fin
        : "todos") as SearchParams["finalidade"],
      tipo: str(raw.tipo),
      bairro: str(raw.bairro),
      quartos: str(raw.quartos),
      banheiros: str(raw.banheiros),
      vagas: str(raw.vagas),
      areaMin: str(raw.areaMin),
      precoMin: str(raw.precoMin),
      precoMax: str(raw.precoMax),
      caracteristicas: str(raw.caracteristicas),
    };
  },
  head: () => ({
    meta: [
      { title: "Buscar imóveis — imob365" },
      {
        name: "description",
        content: "Encontre imóveis à venda e para alugar em todo o Brasil no marketplace imob365.",
      },
      { property: "og:title", content: "Buscar imóveis — imob365" },
      { property: "og:description", content: "Marketplace nacional de imóveis." },
    ],
  }),
  component: Buscar,
});

function Buscar() {
  const sp = Route.useSearch();
  const [items, setItems] = useState<any[]>([]);
  const fotosMapa = useFotosPublicas(items.map((i) => i.id));
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(sp.q || "");
  const [searchDebounced, setSearchDebounced] = useState(search);
  const [finalidade, setFinalidade] = useState<string>(sp.finalidade || "todos");
  const [tipo, setTipo] = useState<string>(sp.tipo || "");
  const [quartos, setQuartos] = useState<string>(sp.quartos || "");
  const [banheiros, setBanheiros] = useState<string>(sp.banheiros || "");
  const [vagas, setVagas] = useState<string>(sp.vagas || "");
  const [precoMin, setPrecoMin] = useState<string>(sp.precoMin || "");
  const [precoMax, setPrecoMax] = useState<string>(sp.precoMax || "");
  const [areaMin, setAreaMin] = useState<string>(sp.areaMin || "");
  const [view, setView] = useState<"lista" | "mapa">("lista");
  const [mounted, setMounted] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveAlert, setSaveAlert] = useState(true);
  const [outraFinalidadeCount, setOutraFinalidadeCount] = useState<number | null>(null);
  // Total de resultados (todas as páginas) e página atual, vinculada à chave dos filtros.
  const [total, setTotal] = useState(0);
  const [pag, setPag] = useState<{ key: string; n: number }>({ key: "", n: 1 });

  // Advanced filters state
  const [suites, setSuites] = useState<string>("");
  const [aceitaFinanciamento, setAceitaFinanciamento] = useState<boolean | null>(null);
  const [aceitaPermuta, setAceitaPermuta] = useState<boolean | null>(null);
  const [caracteristicasSelecionadas, setCaracteristicasSelecionadas] = useState<string[]>(() =>
    (sp.caracteristicas || "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean)
      .map(canonicalizarCaracteristica),
  );
  const [showAdvanced, setShowAdvanced] = useState<boolean>(!!sp.caracteristicas);
  // Pedido feito na caixa de IA da home + o que a IA entendeu (faixa no topo)
  const [buscaIa, setBuscaIa] = useState<{ pedido: string; resposta: string } | null>(null);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(BUSCA_IA_STORAGE_KEY);
      if (raw) {
        setBuscaIa(JSON.parse(raw));
        sessionStorage.removeItem(BUSCA_IA_STORAGE_KEY);
      }
    } catch {
      /* storage bloqueado: segue sem a faixa */
    }
  }, []);

  const { user } = useAuth();
  const salvar = useServerFn(salvarBusca);

  // Conversational Search State (Sprint 6)
  const [conversationalOpen, setConversationalOpen] = useState(false);
  const [conversationalInput, setConversationalInput] = useState("");
  const [aiAssistantMsg, setAiAssistantMsg] = useState<string>(
    "Olá! Sou o assistente inteligente da imob365. Descreva o imóvel ideal para você (Ex: 'apartamento de 3 quartos com churrasqueira no centro até 600 mil') e eu configurarei todos os filtros num passe de mágica!",
  );
  const [aiLoading, setAiLoading] = useState(false);

  const callConversationalSearch = useServerFn(interpretarBuscaConversacional);

  async function handleConversationalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!conversationalInput.trim()) return;
    setAiLoading(true);
    try {
      const resp = await callConversationalSearch({
        data: { mensagem: conversationalInput.trim() },
      });
      const bot = resp.bot;

      // Apply parsed filters
      if (bot.finalidade) setFinalidade(bot.finalidade);
      if (bot.tipo) setTipo(bot.tipo);
      if (bot.quartos) setQuartos(bot.quartos);
      if (bot.banheiros) setBanheiros(bot.banheiros);
      if (bot.precoMax) setPrecoMax(bot.precoMax);
      if (bot.precoMin) setPrecoMin(bot.precoMin);
      if (bot.areaMin) setAreaMin(bot.areaMin);
      if (bot.q) setSearch(bot.q);
      if (
        Array.isArray(bot.caracteristicasSelecionadas) &&
        bot.caracteristicasSelecionadas.length > 0
      ) {
        setCaracteristicasSelecionadas(
          bot.caracteristicasSelecionadas.map((c: string) => canonicalizarCaracteristica(c)),
        );
        setShowAdvanced(true);
      }

      setAiAssistantMsg(
        bot.resposta_amigavel ||
          "Configurações ajustadas com sucesso! Dê uma olhada nas correspondências.",
      );
      setConversationalInput("");
      toast.success("🤖 Filtros atualizados pela Inteligência Artificial!");
    } catch (err: any) {
      toast.error(err instanceof Error ? err.message : "Erro na busca inteligente.");
    } finally {
      setAiLoading(false);
    }
  }

  useEffect(() => setMounted(true), []);

  // Debounce da digitação livre antes de disparar consulta ao banco — sem
  // isso, cada tecla digitada faria uma requisição nova.
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  // Normaliza acento/caixa — sem isso, buscar "sao paulo" (como a maioria
  // digita no celular, sem acento) não batia com imóveis cadastrados como
  // "São Paulo"/"SÃO PAULO". Ainda usada aqui pro termo ir normalizado pro
  // banco (a coluna busca_localizacao já é normalizada do lado do Postgres,
  // então os dois lados precisam da mesma normalização).
  function normalizarBusca(v: string): string {
    return v
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  // Chave estável dos filtros: quando ela muda, a página volta a 1 (sem precisar
  // de um effect extra que dispararia uma consulta a mais).
  const filtrosKey = JSON.stringify([
    finalidade,
    tipo,
    quartos,
    banheiros,
    vagas,
    areaMin,
    precoMin,
    precoMax,
    searchDebounced,
    sp.bairro,
    suites,
    aceitaFinanciamento,
    aceitaPermuta,
    caracteristicasSelecionadas,
  ]);
  const paginaAtual = pag.key === filtrosKey ? pag.n : 1;
  const totalPaginas = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setLoading(true);
      // Filtros aplicados NO BANCO, antes da paginação (mesmos critérios de antes).
      const termoQ = normalizarBusca(searchDebounced || "");
      const termoBairro = normalizarBusca(sp.bairro || "");
      const aplicarFiltros = (q: any): any => {
        q = q.eq("publicado", true).eq("status", "ativo");
        // Texto (cidade/bairro/palavra-chave) via coluna gerada busca_localizacao (GIN trigram).
        if (termoQ) q = q.ilike("busca_localizacao", `%${termoQ}%`);
        if (termoBairro) q = q.ilike("busca_localizacao", `%${termoBairro}%`);
        if (finalidade !== "todos") q = q.eq("finalidade", finalidade);
        if (tipo) q = q.eq("tipo", tipo);
        const quartosN = Number(quartos);
        if (quartosN > 0) q = q.gte("quartos", quartosN);
        const banheirosN = Number(banheiros);
        if (banheirosN > 0) q = q.gte("banheiros", banheirosN);
        const vagasN = Number(vagas);
        if (vagasN > 0) q = q.gte("vagas", vagasN);
        const areaMinN = Number(areaMin);
        if (areaMinN > 0) q = q.gte("area_util", areaMinN);
        const precoMinN = Number(precoMin);
        if (precoMinN > 0) q = q.gte("preco", precoMinN);
        const precoMaxN = Number(precoMax);
        if (precoMaxN > 0) q = q.lte("preco", precoMaxN);
        // Mesmo critério do antigo filtro no cliente: imóvel sem o dado (null) não é excluído.
        const suitesN = Number(suites);
        if (suitesN > 0) q = q.or(`suites.is.null,suites.gte.${suitesN}`);
        if (aceitaFinanciamento !== null) q = q.eq("aceita_financiamento", aceitaFinanciamento);
        if (aceitaPermuta !== null) q = q.eq("aceita_permuta", aceitaPermuta);
        return q;
      };
      // Só a capa: embed da galeria ordenado (capa primeiro, depois ordem) e limitado a 1.
      const comCapa = (q: any): any =>
        q
          .order("capa", { referencedTable: "imovel_fotos", ascending: false })
          .order("ordem", { referencedTable: "imovel_fotos", ascending: true })
          .limit(1, { referencedTable: "imovel_fotos" });

      const from = (paginaAtual - 1) * PAGE_SIZE;
      let rows: any[] = [];
      let totalNovo = 0;

      if (caracteristicasSelecionadas.length === 0) {
        const { data, count } = await comCapa(
          aplicarFiltros(supabase.from("imoveis").select(SELECT_CARD, { count: "exact" }))
            .order("updated_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, from + PAGE_SIZE - 1),
        );
        rows = data ?? [];
        totalNovo = count ?? 0;
      } else {
        // Características: a correspondência é parcial ("Piscina" casa com
        // "Piscina aquecida") e não dá pra expressar com os operadores do
        // PostgREST sobre array. Então: varre só id+características dos candidatos
        // (sem fotos, leve), casa no cliente e busca no banco apenas a página pedida.
        const { data: candidatos } = await aplicarFiltros(
          supabase.from("imoveis").select("id,caracteristicas"),
        )
          .order("updated_at", { ascending: false })
          .order("id", { ascending: true })
          .limit(1000);
        const ids = (candidatos ?? [])
          .filter((c: any) => {
            const itemCaracts: string[] = (c.caracteristicas || []).map(normCaract);
            return caracteristicasSelecionadas.every((sel) => {
              const alvo = normCaract(sel);
              return itemCaracts.some((ic) => ic.includes(alvo));
            });
          })
          .map((c: any) => c.id as string);
        totalNovo = ids.length;
        const pageIds = ids.slice(from, from + PAGE_SIZE);
        if (pageIds.length > 0) {
          const { data } = await comCapa(
            supabase.from("imoveis").select(SELECT_CARD).in("id", pageIds),
          );
          rows = (data ?? []).sort(
            (a: any, b: any) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id),
          );
        }
      }

      if (cancelado) return;
      setItems(rows.map((d: any) => ({ ...d, capa: d.imovel_fotos?.[0]?.storage_path ?? null })));
      setTotal(totalNovo);
      setLoading(false);
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtrosKey, paginaAtual]);

  // Os filtros avançados agora vão para o banco; a lista já chega filtrada da página.
  const filtered = items;

  const outraFinalidade =
    finalidade === "venda" ? "aluguel" : finalidade === "aluguel" ? "venda" : null;

  // Achado real: buscar "São Bernardo do Campo" (ou qualquer cidade que só
  // tenha imóvel de aluguel cadastrado) na home dava "nenhum imóvel
  // encontrado" sem explicação nenhuma, porque a home busca por padrão na
  // aba "Comprar" — não é bug de acento/caixa (já confirmado que não
  // influencia), é a finalidade escondendo resultados que existem do outro
  // lado. Avisa o usuário e oferece trocar de aba em vez de parecer que a
  // busca simplesmente não funciona.
  useEffect(() => {
    if (loading || !outraFinalidade) {
      setOutraFinalidadeCount(null);
      return;
    }
    const term = normalizarBusca(searchDebounced || sp.q || "");
    if (!term || total > 0) {
      setOutraFinalidadeCount(null);
      return;
    }
    let cancelado = false;
    (async () => {
      const { count } = await supabase
        .from("imoveis")
        .select("id", { count: "exact", head: true })
        .eq("publicado", true)
        .eq("status", "ativo")
        .eq("finalidade", outraFinalidade as "venda" | "aluguel" | "temporada")
        .ilike("busca_localizacao", `%${term}%`);
      if (cancelado) return;
      setOutraFinalidadeCount(count ?? 0);
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, finalidade, searchDebounced, sp.q, total]);

  const pontosMapa = useMemo(() => {
    return filtered
      .filter((i) => i.latitude != null && i.longitude != null)
      .map((i) => ({
        id: i.id,
        slug: i.slug,
        titulo: i.titulo,
        preco: Number(i.preco) || 0,
        latitude: Number(i.latitude),
        longitude: Number(i.longitude),
        endereco_bairro: i.endereco_bairro,
        endereco_cidade: i.endereco_cidade,
        capa_url: urlFotoPublica(fotosMapa, i.id, i.capa) || null,
      }));
  }, [filtered, fotosMapa]);

  async function handleSalvarBusca() {
    if (!user) {
      toast.error("Faça login para salvar buscas.");
      return;
    }
    if (!saveName.trim()) {
      toast.error("Dê um nome para a busca.");
      return;
    }
    try {
      await salvar({
        data: {
          nome: saveName.trim(),
          alerta_email: saveAlert,
          filtros: {
            q: search,
            finalidade,
            tipo,
            quartos,
            vagas,
            precoMin,
            precoMax,
            areaMin,
            bairro: sp.bairro,
          },
        },
      });
      toast.success("Busca salva!");
      setSaveOpen(false);
      setSaveName("");
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao salvar");
    }
  }

  return (
    <div className="hero-brand min-h-screen bg-white dark:bg-[#0b1220]">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 md:px-6 md:pt-10">
        {buscaIa && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-violet-500/5 to-transparent p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-primary">
                Busca feita pela IA da imoB365
              </p>
              <p className="mt-0.5 truncate text-muted-foreground" title={buscaIa.pedido}>
                Você pediu: <span className="italic text-foreground">“{buscaIa.pedido}”</span>
              </p>
              {buscaIa.resposta && <p className="mt-1 text-foreground">{buscaIa.resposta}</p>}
            </div>
            <button
              type="button"
              onClick={() => setBuscaIa(null)}
              className="shrink-0 text-xs font-semibold text-muted-foreground hover:text-foreground"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>
        )}
        <div className="glass-fosco flex flex-wrap items-end justify-between gap-3 rounded-[28px] p-6 md:p-8">
          <div>
            <span className="inline-block rounded-full border border-primary/30 bg-primary/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-primary">
              Catálogo nacional
            </span>
            <h1 className="font-brand-display mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">
              Buscar <span className="text-primary">imóveis</span>
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Filtre por cidade, tipo, preço e características, e veja no mapa ou na lista.
            </p>
          </div>
          <div className="flex gap-2">
            <div className="inline-flex rounded-md border border-border bg-card p-0.5">
              <Button
                size="sm"
                variant={view === "lista" ? "default" : "ghost"}
                onClick={() => setView("lista")}
              >
                <List className="mr-1.5 h-4 w-4" /> Lista
              </Button>
              <Button
                size="sm"
                variant={view === "mapa" ? "default" : "ghost"}
                onClick={() => setView("mapa")}
              >
                <MapIcon className="mr-1.5 h-4 w-4" /> Mapa
              </Button>
            </div>
            <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                  <BookmarkPlus className="mr-1.5 h-4 w-4" /> Salvar busca
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Salvar esta busca</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label htmlFor="nome">Nome</Label>
                    <Input
                      id="nome"
                      value={saveName}
                      onChange={(e) => setSaveName(e.target.value)}
                      placeholder="Ex.: 2 quartos no Canto do Forte"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="alerta">Avisar por e-mail novos imóveis</Label>
                    <Switch id="alerta" checked={saveAlert} onCheckedChange={setSaveAlert} />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setSaveOpen(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={handleSalvarBusca}>Salvar</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="glass-fosco mt-6 space-y-4 rounded-3xl p-5 md:p-6">
          <div className="grid gap-3 md:grid-cols-12">
            <Input
              placeholder="Cidade, bairro ou palavra-chave"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="md:col-span-4"
            />
            <Select value={finalidade} onValueChange={setFinalidade}>
              <SelectTrigger className="md:col-span-2">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas finalidades</SelectItem>
                <SelectItem value="venda">Venda</SelectItem>
                <SelectItem value="aluguel">Aluguel</SelectItem>
                <SelectItem value="temporada">Temporada</SelectItem>
              </SelectContent>
            </Select>
            <Select value={tipo || "todos"} onValueChange={(v) => setTipo(v === "todos" ? "" : v)}>
              <SelectTrigger className="md:col-span-2">
                <SelectValue placeholder="Tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos tipos</SelectItem>
                <SelectItem value="apartamento">Apartamento</SelectItem>
                <SelectItem value="casa">Casa</SelectItem>
                <SelectItem value="terreno">Terreno</SelectItem>
                <SelectItem value="comercial">Comercial</SelectItem>
                <SelectItem value="rural">Rural</SelectItem>
              </SelectContent>
            </Select>
            <Select value={quartos || "0"} onValueChange={(v) => setQuartos(v === "0" ? "" : v)}>
              <SelectTrigger className="md:col-span-2">
                <SelectValue placeholder="Quartos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Quartos: qualquer</SelectItem>
                <SelectItem value="1">1+</SelectItem>
                <SelectItem value="2">2+</SelectItem>
                <SelectItem value="3">3+</SelectItem>
                <SelectItem value="4">4+</SelectItem>
              </SelectContent>
            </Select>
            <Select value={vagas || "0"} onValueChange={(v) => setVagas(v === "0" ? "" : v)}>
              <SelectTrigger className="md:col-span-2">
                <SelectValue placeholder="Vagas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Vagas: qualquer</SelectItem>
                <SelectItem value="1">1+</SelectItem>
                <SelectItem value="2">2+</SelectItem>
                <SelectItem value="3">3+</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <Input
              type="number"
              placeholder="Preço mín."
              value={precoMin}
              onChange={(e) => setPrecoMin(e.target.value)}
            />
            <Input
              type="number"
              placeholder="Preço máx."
              value={precoMax}
              onChange={(e) => setPrecoMax(e.target.value)}
            />
            <Input
              type="number"
              placeholder="Área mín. (m²)"
              value={areaMin}
              onChange={(e) => setAreaMin(e.target.value)}
            />
            <Button
              variant="outline"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full justify-between"
            >
              <span>⚙️ Filtros Avançados</span>
              <span className="text-xs text-muted-foreground">
                {showAdvanced ? "Ocultar" : "Mostrar"}
              </span>
            </Button>
          </div>

          {showAdvanced && (
            <div className="mt-4 pt-4 border-t border-border space-y-4 animate-fade-in">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                <div>
                  <Label className="text-xs font-semibold">Banheiros</Label>
                  <Select
                    value={banheiros || "0"}
                    onValueChange={(v) => setBanheiros(v === "0" ? "" : v)}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Qualquer quantidade</SelectItem>
                      <SelectItem value="1">1+ banheiro</SelectItem>
                      <SelectItem value="2">2+ banheiros</SelectItem>
                      <SelectItem value="3">3+ banheiros</SelectItem>
                      <SelectItem value="4">4+ banheiros</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Suítes</Label>
                  <Select
                    value={suites || "0"}
                    onValueChange={(v) => setSuites(v === "0" ? "" : v)}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Qualquer quantidade</SelectItem>
                      <SelectItem value="1">1+ suíte</SelectItem>
                      <SelectItem value="2">2+ suítes</SelectItem>
                      <SelectItem value="3">3+ suítes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col justify-center space-y-2 select-none">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="financiamento" className="text-xs font-semibold">
                      Aceita Financiamento
                    </Label>
                    <Switch
                      id="financiamento"
                      checked={aceitaFinanciamento === true}
                      onCheckedChange={(checked) => setAceitaFinanciamento(checked ? true : null)}
                    />
                  </div>
                </div>

                <div className="flex flex-col justify-center space-y-2 select-none">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="permuta" className="text-xs font-semibold">
                      Aceita Permuta
                    </Label>
                    <Switch
                      id="permuta"
                      checked={aceitaPermuta === true}
                      onCheckedChange={(checked) => setAceitaPermuta(checked ? true : null)}
                    />
                  </div>
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold block mb-2">
                  Características do Imóvel
                </Label>
                <div className="flex flex-wrap gap-2">
                  {CARACTERISTICAS_OPCOES.map((caract) => {
                    const isSelected = caracteristicasSelecionadas.includes(caract);
                    return (
                      <button
                        key={caract}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setCaracteristicasSelecionadas(
                              caracteristicasSelecionadas.filter((c) => c !== caract),
                            );
                          } else {
                            setCaracteristicasSelecionadas([
                              ...caracteristicasSelecionadas,
                              caract,
                            ]);
                          }
                        }}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-all ${
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary font-medium"
                            : "bg-background text-muted-foreground border-border hover:bg-muted/50"
                        }`}
                      >
                        {caract}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <span>{loading ? "Carregando…" : `${total} resultado${total === 1 ? "" : "s"}`}</span>
            {(tipo ||
              quartos ||
              banheiros ||
              vagas ||
              precoMin ||
              precoMax ||
              areaMin ||
              suites ||
              aceitaFinanciamento !== null ||
              aceitaPermuta !== null ||
              caracteristicasSelecionadas.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setTipo("");
                  setQuartos("");
                  setBanheiros("");
                  setVagas("");
                  setPrecoMin("");
                  setPrecoMax("");
                  setAreaMin("");
                  setSuites("");
                  setAceitaFinanciamento(null);
                  setAceitaPermuta(null);
                  setCaracteristicasSelecionadas([]);
                }}
                className="text-primary hover:underline font-semibold"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        <div className="mt-8">
          {view === "mapa" ? (
            mounted ? (
              <Suspense
                fallback={
                  <div className="flex h-[600px] items-center justify-center text-sm text-muted-foreground">
                    Carregando mapa…
                  </div>
                }
              >
                <MapaImoveis pontos={pontosMapa} />
              </Suspense>
            ) : (
              <div className="flex h-[600px] items-center justify-center text-sm text-muted-foreground">
                Carregando mapa…
              </div>
            )
          ) : loading ? (
            <p className="text-center text-sm text-muted-foreground">Carregando…</p>
          ) : filtered.length === 0 ? (
            <div className="glass-fosco rounded-3xl p-16 text-center text-sm text-muted-foreground">
              <p>
                Nenhum imóvel
                {finalidade !== "todos" &&
                  ` para ${finalidade === "aluguel" ? "alugar" : "comprar"}`}{" "}
                encontrado
                {(search || sp.q) && (
                  <>
                    {" "}
                    para <strong className="text-foreground">{search || sp.q}</strong>
                  </>
                )}
                .
              </p>
              {outraFinalidade && outraFinalidadeCount ? (
                <p className="mt-3">
                  Encontramos {outraFinalidadeCount}{" "}
                  {outraFinalidadeCount === 1 ? "imóvel" : "imóveis"} pra{" "}
                  {outraFinalidade === "aluguel" ? "alugar" : "comprar"} nessa região.{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline underline-offset-2"
                    onClick={() => setFinalidade(outraFinalidade)}
                  >
                    Ver imóveis pra {outraFinalidade === "aluguel" ? "alugar" : "comprar"}
                  </button>
                </p>
              ) : null}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((i: any) => (
                <div
                  key={i.id}
                  className="group relative overflow-hidden rounded-3xl border border-black/5 bg-white/80 shadow-[0_14px_40px_-28px_rgba(15,23,42,0.45)] backdrop-blur-xl transition hover:-translate-y-0.5 dark:border-white/10 dark:bg-white/5"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
                    <Link
                      to="/imovel/$slug"
                      params={{ slug: i.slug }}
                      className="block h-full w-full"
                    >
                      {i.capa && urlFotoPublica(fotosMapa, i.id, i.capa) ? (
                        <img
                          src={urlFotoPublica(fotosMapa, i.id, i.capa)}
                          alt={i.titulo}
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          Sem foto
                        </div>
                      )}
                    </Link>
                    <div className="absolute right-2 top-2 z-10">
                      <FavoritoButton imovelId={i.id} className="shadow-sm" />
                    </div>
                    <div className="absolute left-2 top-2 z-10">
                      <CompararCheckbox imovelId={i.id} className="shadow-sm" />
                    </div>
                  </div>
                  <Link to="/imovel/$slug" params={{ slug: i.slug }} className="block p-4">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                        {FINALIDADE_LABEL[i.finalidade]}
                      </span>
                      <span className="text-muted-foreground">{TIPO_LABEL[i.tipo]}</span>
                    </div>
                    <h3 className="mt-2 line-clamp-2 font-semibold leading-tight group-hover:text-primary transition-colors">
                      {i.titulo}
                    </h3>
                    {(i.endereco_cidade || i.endereco_bairro) && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" />
                        {[
                          i.endereco_bairro,
                          i.endereco_cidade && `${i.endereco_cidade}/${i.endereco_uf ?? ""}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                      {i.quartos != null && (
                        <span className="flex items-center gap-1">
                          <Bed className="h-3 w-3" />
                          {i.quartos}
                        </span>
                      )}
                      {i.banheiros != null && (
                        <span className="flex items-center gap-1">
                          <Bath className="h-3 w-3" />
                          {i.banheiros}
                        </span>
                      )}
                      {i.area_util != null && (
                        <span className="flex items-center gap-1">
                          <Maximize2 className="h-3 w-3" />
                          {i.area_util} m²
                        </span>
                      )}
                    </div>
                    <p className="mt-3 text-lg font-bold text-primary">{formatBRL(i.preco)}</p>
                  </Link>
                </div>
              ))}
            </div>
          )}
          {!loading && total > PAGE_SIZE && (
            <nav
              aria-label="Paginação dos resultados"
              className="mt-8 flex items-center justify-center gap-3 text-sm"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={paginaAtual <= 1}
                onClick={() => setPag({ key: filtrosKey, n: paginaAtual - 1 })}
              >
                Anterior
              </Button>
              <span className="text-muted-foreground">
                Página {paginaAtual} de {totalPaginas}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={paginaAtual >= totalPaginas}
                onClick={() => setPag({ key: filtrosKey, n: paginaAtual + 1 })}
              >
                Próxima
              </Button>
            </nav>
          )}
        </div>
      </main>

      {/* Botão Flutuante e Painel de Busca Conversacional por IA (Sprint 6) */}
      {/* bottom-24 (não bottom-6) — evita sobrepor o AtendimentoFAB, que ocupa
          o mesmo canto bottom-6/right-6 em toda página pública */}
      <div className="fixed bottom-24 right-6 z-40 select-none">
        {conversationalOpen ? (
          <div className="glass-fosco w-[340px] space-y-3 rounded-3xl p-4 shadow-2xl transition-all duration-300">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-primary" />
                <div>
                  <h4 className="text-xs font-bold text-foreground font-sans">
                    Corretor IA imob365
                  </h4>
                  <span className="text-[10px] text-emerald-600 font-bold block">
                    ● Online e pronto
                  </span>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setConversationalOpen(false)}
                className="h-6 w-6 p-0 hover:bg-muted"
              >
                <X className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </div>

            <div className="max-h-[160px] overflow-y-auto text-xs bg-muted/60 p-3 rounded-lg border border-border/40 whitespace-pre-wrap leading-relaxed text-foreground/90 font-sans">
              {aiLoading ? (
                <div className="flex items-center gap-2 py-1 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span>Configurando filtros ideais...</span>
                </div>
              ) : (
                aiAssistantMsg
              )}
            </div>

            <form onSubmit={handleConversationalSubmit} className="flex gap-1.5 pt-1">
              <Input
                placeholder="Qual perfil de imóvel procura?"
                value={conversationalInput}
                onChange={(e) => setConversationalInput(e.target.value)}
                disabled={aiLoading}
                className="text-xs h-9 bg-background focus-visible:ring-1"
              />
              <Button
                type="submit"
                size="sm"
                disabled={aiLoading || !conversationalInput.trim()}
                className="h-9 w-9 p-0"
              >
                <Send className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConversationalOpen(true)}
            className="flex items-center justify-center gap-2 rounded-full bg-primary hover:bg-primary/95 text-primary-foreground px-4 py-3 shadow-xl transition-all hover:scale-105"
          >
            <Sparkles className="h-4 w-4 animate-pulse" />
            <span className="text-xs font-semibold">Conversar com IA</span>
          </button>
        )}
      </div>

      <SiteFooter />
      <CompararBar />
    </div>
  );
}
