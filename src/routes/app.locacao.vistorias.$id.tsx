import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ArrowLeft, Camera, ClipboardCheck, Printer, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useConfirm } from "@/hooks/useConfirm";
import { actionGuard } from "@/lib/routeGuard";
import { comprimirImagem } from "@/lib/imageCompress";
import { fmtDataBR } from "@/lib/locacaoDatas";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

// Fotos de vistoria ficam no bucket privado 'locacao-vistorias'. Caminhos
// guardados no banco; leitura só por URL assinada de 15 min (CLAUDE.md).
const BUCKET = "locacao-vistorias";
const SIGNED_URL_TTL_S = 15 * 60;

type Estado = "bom" | "regular" | "ruim";
type ItemVistoria = {
  id: string;
  ambiente: string;
  item: string;
  estado: Estado;
  observacao: string;
  fotos: string[];
};
type VistoriaRow = {
  id: string;
  tipo: string;
  data: string;
  responsavel: string | null;
  observacoes: string | null;
  status: string;
  itens: ItemVistoria[];
};
type ContratoResumo = {
  numero: string | null;
  imovel: { titulo: string | null } | null;
} | null;

const TIPO_LABEL: Record<string, string> = {
  entrada: "Entrada",
  saida: "Saída",
  periodica: "Periódica",
};
const STATUS_LABEL: Record<string, string> = {
  agendada: "Agendada",
  realizada: "Realizada",
};
const ESTADO_LABEL: Record<Estado, string> = { bom: "Bom", regular: "Regular", ruim: "Ruim" };
const ESTADO_COR: Record<Estado, string> = {
  bom: "text-emerald-600",
  regular: "text-amber-600",
  ruim: "text-destructive",
};
const ESTADO_RANK: Record<Estado, number> = { bom: 0, regular: 1, ruim: 2 };

// Modelos prontos de checklist por ambiente. O usuário pode adicionar ambientes
// (ex.: "Quarto 2") usando um modelo como base.
const MODELOS: { id: string; label: string; itens: string[] }[] = [
  {
    id: "sala",
    label: "Sala",
    itens: [
      "Paredes e pintura",
      "Piso",
      "Teto",
      "Janelas e vidros",
      "Portas",
      "Tomadas e interruptores",
      "Iluminação",
    ],
  },
  {
    id: "cozinha",
    label: "Cozinha",
    itens: [
      "Pia e torneira",
      "Armários e gavetas",
      "Bancada",
      "Piso",
      "Azulejos",
      "Cooktop/fogão",
      "Paredes e pintura",
    ],
  },
  {
    id: "quarto",
    label: "Quarto",
    itens: [
      "Paredes e pintura",
      "Piso",
      "Janelas e esquadrias",
      "Portas e fechadura",
      "Armário",
      "Tomadas e interruptores",
      "Iluminação",
    ],
  },
  {
    id: "banheiro",
    label: "Banheiro",
    itens: [
      "Vaso sanitário",
      "Box e chuveiro",
      "Torneiras e metais",
      "Azulejos",
      "Piso",
      "Ralo",
      "Espelho e armário",
    ],
  },
  {
    id: "area_externa",
    label: "Área externa",
    itens: [
      "Piso da área",
      "Muro e grades",
      "Portão",
      "Jardim e paisagismo",
      "Iluminação externa",
      "Fachada e caixa de correio",
    ],
  },
];
const MODELO_POR_ID = Object.fromEntries(MODELOS.map((m) => [m.id, m]));

const cadastroSchema = z.object({
  tipo: z.enum(["entrada", "saida", "periodica"]),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data"),
  responsavel: z.string().trim().max(120, "Máximo de 120 caracteres").optional(),
  observacoes: z.string().trim().max(2000, "Máximo de 2000 caracteres").optional(),
  status: z.enum(["agendada", "realizada"]),
});

export const Route = createFileRoute("/app/locacao/vistorias/$id")({
  beforeLoad: actionGuard("imobiliario", "write"),
  head: () => ({ meta: [{ title: "Vistorias da locação — imob365" }] }),
  component: VistoriasLocacao,
});

function novoId(): string {
  return crypto.randomUUID();
}

function montarItens(modeloId: string, ambiente: string): ItemVistoria[] {
  const modelo = MODELO_POR_ID[modeloId];
  return (modelo?.itens ?? []).map((item) => ({
    id: novoId(),
    ambiente,
    item,
    estado: "bom",
    observacao: "",
    fotos: [],
  }));
}

function agruparPorAmbiente(itens: ItemVistoria[]): [string, ItemVistoria[]][] {
  const mapa = new Map<string, ItemVistoria[]>();
  for (const i of itens) {
    const lista = mapa.get(i.ambiente) ?? [];
    lista.push(i);
    mapa.set(i.ambiente, lista);
  }
  return [...mapa.entries()];
}

type LinhaComparacao = {
  ambiente: string;
  item: string;
  entrada: ItemVistoria | undefined;
  saida: ItemVistoria | undefined;
  piorou: boolean;
};

function compararVistorias(entrada: ItemVistoria[], saida: ItemVistoria[]): LinhaComparacao[] {
  const chave = (i: ItemVistoria) => `${i.ambiente}\u0000${i.item}`;
  const mapaE = new Map(entrada.map((i) => [chave(i), i]));
  const mapaS = new Map(saida.map((i) => [chave(i), i]));
  const chaves = [...new Set([...mapaE.keys(), ...mapaS.keys()])];
  return chaves.map((k) => {
    const e = mapaE.get(k);
    const s = mapaS.get(k);
    const ref = (e ?? s) as ItemVistoria;
    return {
      ambiente: ref.ambiente,
      item: ref.item,
      entrada: e,
      saida: s,
      piorou: !!e && !!s && ESTADO_RANK[s.estado] > ESTADO_RANK[e.estado],
    };
  });
}

function normalizarVistoria(v: VistoriaRow): VistoriaRow {
  // itens ainda não está no tipo gerado do Supabase (migração 20261201110000).
  return { ...v, itens: Array.isArray(v.itens) ? v.itens : [] };
}

function VistoriasLocacao() {
  const { id: contratoId } = Route.useParams();
  const { tenantId } = useAuth();
  const { confirmDialog, ConfirmDialog } = useConfirm();

  const [contrato, setContrato] = useState<ContratoResumo>(null);
  const [locatario, setLocatario] = useState<string | null>(null);
  const [vistorias, setVistorias] = useState<VistoriaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [novoAberto, setNovoAberto] = useState(false);
  const [editandoCadastroId, setEditandoCadastroId] = useState<string | null>(null);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [itensDraft, setItensDraft] = useState<ItemVistoria[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [enviandoFoto, setEnviandoFoto] = useState<string | null>(null);
  const [novoAmbienteModelo, setNovoAmbienteModelo] = useState(MODELOS[0].id);
  const [novoAmbienteNome, setNovoAmbienteNome] = useState("");
  const [compEntradaId, setCompEntradaId] = useState("");
  const [compSaidaId, setCompSaidaId] = useState("");
  const [signed, setSigned] = useState<Record<string, string>>({});

  const selecionada = vistorias.find((v) => v.id === selecionadaId) ?? null;
  const entradas = vistorias.filter((v) => v.tipo === "entrada");
  const saidas = vistorias.filter((v) => v.tipo === "saida");

  async function carregar() {
    if (!tenantId) return;
    setLoading(true);
    const [{ data: c }, { data: partes }, { data: vs, error }] = await Promise.all([
      supabase
        .from("contratos")
        .select("numero,imovel:imoveis(titulo)")
        .eq("id", contratoId)
        .eq("tenant_id", tenantId)
        .maybeSingle(),
      supabase
        .from("contrato_partes")
        .select("nome")
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId)
        .eq("papel", "locatario")
        .limit(1),
      supabase
        .from("locacao_vistorias")
        .select("*")
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId)
        .order("data", { ascending: false }),
    ]);
    if (error) toast.error(error.message);
    setContrato((c as unknown as ContratoResumo) ?? null);
    setLocatario(partes?.[0]?.nome ?? null);
    // Cast restrito à leitura: 'itens' ainda não existe no tipo gerado.
    setVistorias(((vs ?? []) as unknown as VistoriaRow[]).map(normalizarVistoria));
    setLoading(false);
  }

  useEffect(() => {
    if (tenantId) carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, contratoId]);

  // Ao trocar de vistoria selecionada, o rascunho do checklist acompanha o banco.
  useEffect(() => {
    setItensDraft(selecionada?.itens ?? []);
    setNovoAmbienteNome("");
    if (selecionada) assinar(selecionada.itens.flatMap((i) => i.fotos));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selecionadaId, vistorias]);

  // Comparação: padrão = primeira entrada e primeira saída do contrato.
  useEffect(() => {
    const e =
      compEntradaId && entradas.some((v) => v.id === compEntradaId)
        ? compEntradaId
        : (entradas[0]?.id ?? "");
    const s =
      compSaidaId && saidas.some((v) => v.id === compSaidaId) ? compSaidaId : (saidas[0]?.id ?? "");
    setCompEntradaId(e);
    setCompSaidaId(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistorias]);

  const compEntrada = vistorias.find((v) => v.id === compEntradaId) ?? null;
  const compSaida = vistorias.find((v) => v.id === compSaidaId) ?? null;
  const linhasComparacao = useMemo(
    () => (compEntrada && compSaida ? compararVistorias(compEntrada.itens, compSaida.itens) : []),
    [compEntrada, compSaida],
  );

  useEffect(() => {
    if (compEntrada && compSaida) {
      assinar([...compEntrada.itens, ...compSaida.itens].flatMap((i) => i.fotos));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compEntradaId, compSaidaId]);

  async function assinar(paths: string[]) {
    const unicos = [...new Set(paths)];
    if (unicos.length === 0) return;
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(unicos, SIGNED_URL_TTL_S);
    if (error || !data) {
      toast.error("Não foi possível carregar as fotos");
      return;
    }
    const novos: Record<string, string> = {};
    for (const d of data) {
      if (d.path && d.signedUrl) novos[d.path] = d.signedUrl;
    }
    setSigned((prev) => ({ ...prev, ...novos }));
  }

  // Grava o checklist (itens) e, opcionalmente, apaga fotos que saíram dele.
  async function persistirItens(
    vistoriaId: string,
    novos: ItemVistoria[],
    removidas: string[] = [],
  ) {
    if (!tenantId) return false;
    // Objeto em variável (não literal) para não acusar 'itens' fora do tipo gerado.
    const payload = { itens: novos };
    const { error } = await supabase
      .from("locacao_vistorias")
      .update(payload)
      .eq("id", vistoriaId)
      .eq("tenant_id", tenantId);
    if (error) {
      toast.error(error.message);
      return false;
    }
    // Só apaga do Storage depois que o banco confirmou a remoção das referências.
    if (removidas.length > 0) {
      await supabase.storage.from(BUCKET).remove(removidas);
    }
    setVistorias((prev) => prev.map((v) => (v.id === vistoriaId ? { ...v, itens: novos } : v)));
    return true;
  }

  async function salvarChecklist() {
    if (!selecionada) return;
    setSalvando(true);
    const ok = await persistirItens(selecionada.id, itensDraft);
    setSalvando(false);
    if (ok) toast.success("Checklist salvo");
  }

  function atualizarItem(
    itemId: string,
    patch: Partial<Pick<ItemVistoria, "estado" | "observacao">>,
  ) {
    setItensDraft((prev) => prev.map((i) => (i.id === itemId ? { ...i, ...patch } : i)));
  }

  async function enviarFoto(itemId: string, arquivo: File) {
    if (!tenantId || !selecionada) return;
    if (!arquivo.type.startsWith("image/")) {
      toast.error("Envie um arquivo de imagem");
      return;
    }
    setEnviandoFoto(itemId);
    try {
      const processado = await comprimirImagem(arquivo);
      const ext =
        processado.type === "image/webp" ? "webp" : arquivo.name.split(".").pop() || "jpg";
      const path = `${tenantId}/${contratoId}/${novoId()}.${ext}`;
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, processado, { cacheControl: "3600", contentType: processado.type });
      if (error) throw error;

      // Fotos são gravadas na hora (evita arquivo órfão no Storage).
      const novos = itensDraft.map((i) =>
        i.id === itemId ? { ...i, fotos: [...i.fotos, path] } : i,
      );
      setItensDraft(novos);
      const ok = await persistirItens(selecionada.id, novos);
      if (!ok) {
        await supabase.storage.from(BUCKET).remove([path]);
        return;
      }
      await assinar([path]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar a foto");
    } finally {
      setEnviandoFoto(null);
    }
  }

  async function removerFoto(itemId: string, path: string) {
    if (!selecionada) return;
    const ok = await confirmDialog("Remover esta foto? A imagem será apagada do armazenamento.", {
      title: "Remover foto",
    });
    if (!ok) return;
    const novos = itensDraft.map((i) =>
      i.id === itemId ? { ...i, fotos: i.fotos.filter((f) => f !== path) } : i,
    );
    setItensDraft(novos);
    await persistirItens(selecionada.id, novos, [path]);
  }

  function adicionarAmbiente() {
    const modelo = MODELO_POR_ID[novoAmbienteModelo];
    if (!modelo) return;
    const nome = novoAmbienteNome.trim() || modelo.label;
    if (nome.length > 60) {
      toast.error("Nome do ambiente: máximo de 60 caracteres");
      return;
    }
    const jaExiste = itensDraft.some((i) => i.ambiente.toLowerCase() === nome.toLowerCase());
    if (jaExiste) {
      toast.error(`Já existe um ambiente chamado "${nome}" nesta vistoria`);
      return;
    }
    setItensDraft((prev) => [...prev, ...montarItens(novoAmbienteModelo, nome)]);
    setNovoAmbienteNome("");
  }

  async function removerAmbiente(ambiente: string) {
    if (!selecionada) return;
    const ok = await confirmDialog(
      `Remover o ambiente "${ambiente}" e suas fotos? Essa ação não pode ser desfeita.`,
      { title: "Remover ambiente" },
    );
    if (!ok) return;
    const removidos = itensDraft.filter((i) => i.ambiente === ambiente);
    const fotos = removidos.flatMap((i) => i.fotos);
    const novos = itensDraft.filter((i) => i.ambiente !== ambiente);
    setItensDraft(novos);
    await persistirItens(selecionada.id, novos, fotos);
  }

  async function excluirVistoria(v: VistoriaRow) {
    const ok = await confirmDialog(
      `Excluir a vistoria de ${TIPO_LABEL[v.tipo] ?? v.tipo} de ${fmtDataBR(v.data)}, com seu checklist e fotos?`,
      { title: "Excluir vistoria" },
    );
    if (!ok || !tenantId) return;
    const fotos = v.itens.flatMap((i) => i.fotos);
    const { error } = await supabase
      .from("locacao_vistorias")
      .delete()
      .eq("id", v.id)
      .eq("tenant_id", tenantId);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (fotos.length > 0) await supabase.storage.from(BUCKET).remove(fotos);
    toast.success("Vistoria excluída");
    if (selecionadaId === v.id) setSelecionadaId(null);
    carregar();
  }

  async function salvarCadastro(
    dados: z.infer<typeof cadastroSchema>,
    vistoriaId: string | null,
  ): Promise<boolean> {
    if (!tenantId) return false;
    if (vistoriaId) {
      const patch = {
        tipo: dados.tipo,
        data: dados.data,
        responsavel: dados.responsavel || null,
        observacoes: dados.observacoes || null,
        status: dados.status,
      };
      const { error } = await supabase
        .from("locacao_vistorias")
        .update(patch)
        .eq("id", vistoriaId)
        .eq("tenant_id", tenantId);
      if (error) {
        toast.error(error.message);
        return false;
      }
      toast.success("Vistoria atualizada");
    } else {
      const payload = {
        tenant_id: tenantId,
        contrato_id: contratoId,
        tipo: dados.tipo,
        data: dados.data,
        responsavel: dados.responsavel || null,
        observacoes: dados.observacoes || null,
        status: dados.status,
        // 'itens' fica de fora: o default do banco ('[]') cobre a criação, e o tipo gerado ainda não tem a coluna.
      };
      const { data: criada, error } = await supabase
        .from("locacao_vistorias")
        .insert(payload)
        .select("id")
        .single();
      if (error) {
        toast.error(error.message);
        return false;
      }
      toast.success("Vistoria cadastrada");
      setNovoAberto(false);
      if (criada?.id) setSelecionadaId(criada.id);
    }
    setEditandoCadastroId(null);
    await carregar();
    return true;
  }

  if (loading && !contrato) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando vistorias...</div>;
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4 print:mb-4">
        <div>
          <Link
            to="/app/locacao"
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar às locações
          </Link>
          <h1 className="text-2xl font-semibold">
            Vistorias — contrato #{contrato?.numero ?? "—"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {contrato?.imovel?.titulo ?? "Imóvel não informado"}
            {locatario ? ` · Locatário: ${locatario}` : ""}
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Imprimir
          </Button>
          <Button size="sm" onClick={() => setNovoAberto((v) => !v)}>
            {novoAberto ? "Cancelar" : "Nova vistoria"}
          </Button>
        </div>
      </header>

      {novoAberto && (
        <div className="mb-6 print:hidden">
          <CadastroVistoria
            key="nova"
            onSalvar={(d) => salvarCadastro(d, null)}
            onCancelar={() => setNovoAberto(false)}
          />
        </div>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-medium">Vistorias cadastradas</h2>
        {vistorias.length === 0 ? (
          <Alert>
            <AlertTitle>Nenhuma vistoria ainda</AlertTitle>
            <AlertDescription>
              Cadastre a vistoria de entrada antes da entrega das chaves. Vistorias agendadas para
              os próximos 7 dias geram tarefa de lembrete para o corretor responsável.
            </AlertDescription>
          </Alert>
        ) : (
          <ul className="divide-y rounded-lg border">
            {vistorias.map((v) => (
              <li key={v.id} className="p-4">
                {editandoCadastroId === v.id ? (
                  <CadastroVistoria
                    key={`edit-${v.id}`}
                    inicial={v}
                    onSalvar={(d) => salvarCadastro(d, v.id)}
                    onCancelar={() => setEditandoCadastroId(null)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{TIPO_LABEL[v.tipo] ?? v.tipo}</span>
                        <Badge variant={v.status === "realizada" ? "default" : "outline"}>
                          {STATUS_LABEL[v.status] ?? v.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {fmtDataBR(v.data)}
                        {v.responsavel ? ` · Responsável: ${v.responsavel}` : ""} · {v.itens.length}{" "}
                        itens no checklist
                      </p>
                    </div>
                    <div className="flex gap-2 print:hidden">
                      <Button
                        size="sm"
                        variant={selecionadaId === v.id ? "default" : "outline"}
                        onClick={() => setSelecionadaId(v.id)}
                      >
                        <ClipboardCheck className="mr-1 h-4 w-4" /> Checklist
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditandoCadastroId(v.id)}
                      >
                        Editar dados
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => excluirVistoria(v)}
                        aria-label="Excluir vistoria"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {selecionada && (
        <section className="mb-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-medium">
              Checklist — {TIPO_LABEL[selecionada.tipo] ?? selecionada.tipo} de{" "}
              {fmtDataBR(selecionada.data)}
            </h2>
            <Button
              size="sm"
              className="print:hidden"
              onClick={salvarChecklist}
              disabled={salvando}
            >
              {salvando ? "Salvando..." : "Salvar checklist"}
            </Button>
          </div>
          <p className="mb-4 text-xs text-muted-foreground print:hidden">
            Fotos são salvas assim que enviadas. Estado e observações só são gravados ao clicar em
            "Salvar checklist".
          </p>

          {agruparPorAmbiente(itensDraft).map(([ambiente, itens]) => (
            <div key={ambiente} className="mb-6 rounded-lg border p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-medium">{ambiente}</h3>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive print:hidden"
                  onClick={() => removerAmbiente(ambiente)}
                >
                  Remover ambiente
                </Button>
              </div>
              <div className="space-y-4">
                {itens.map((it) => (
                  <div key={it.id} className="border-t pt-3 first:border-t-0 first:pt-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">{it.item}</span>
                      <div
                        className="flex gap-1 print:hidden"
                        role="group"
                        aria-label={`Estado de ${it.item}`}
                      >
                        {(["bom", "regular", "ruim"] as Estado[]).map((e) => (
                          <button
                            key={e}
                            type="button"
                            aria-pressed={it.estado === e}
                            onClick={() => atualizarItem(it.id, { estado: e })}
                            className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                              it.estado === e
                                ? "border-primary bg-primary text-primary-foreground"
                                : "hover:bg-muted"
                            }`}
                          >
                            {ESTADO_LABEL[e]}
                          </button>
                        ))}
                      </div>
                      <span
                        className={`hidden text-sm font-medium print:inline ${ESTADO_COR[it.estado]}`}
                      >
                        {ESTADO_LABEL[it.estado]}
                      </span>
                    </div>
                    <Input
                      className="mt-2 print:hidden"
                      placeholder="Observação (opcional)"
                      maxLength={500}
                      value={it.observacao}
                      onChange={(e) => atualizarItem(it.id, { observacao: e.target.value })}
                    />
                    {it.observacao && (
                      <p className="mt-1 hidden text-sm print:block">{it.observacao}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {it.fotos.map((path) => (
                        <div
                          key={path}
                          className="group relative h-24 w-24 overflow-hidden rounded-md border"
                        >
                          {signed[path] ? (
                            <img
                              loading="lazy"
                              decoding="async"
                              src={signed[path]}
                              alt={`Foto de ${it.item} — ${ambiente}`}
                              className="h-full w-full object-cover"
                              onError={() => assinar([path])}
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                              Carregando
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => removerFoto(it.id, path)}
                            aria-label="Remover foto"
                            className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white print:hidden"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      <label
                        className={`flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground hover:bg-muted print:hidden ${
                          enviandoFoto === it.id ? "pointer-events-none opacity-50" : ""
                        }`}
                      >
                        <Camera className="h-5 w-5" />
                        {enviandoFoto === it.id ? "Enviando..." : "Adicionar foto"}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) enviarFoto(it.id, f);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-4 print:hidden">
            <div>
              <label
                className="mb-1 block text-xs text-muted-foreground"
                htmlFor="novo-ambiente-modelo"
              >
                Modelo
              </label>
              <select
                id="novo-ambiente-modelo"
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                value={novoAmbienteModelo}
                onChange={(e) => setNovoAmbienteModelo(e.target.value)}
              >
                {MODELOS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[180px] flex-1">
              <label
                className="mb-1 block text-xs text-muted-foreground"
                htmlFor="novo-ambiente-nome"
              >
                Nome (opcional)
              </label>
              <Input
                id="novo-ambiente-nome"
                placeholder={MODELO_POR_ID[novoAmbienteModelo]?.label}
                maxLength={60}
                value={novoAmbienteNome}
                onChange={(e) => setNovoAmbienteNome(e.target.value)}
              />
            </div>
            <Button variant="outline" size="sm" onClick={adicionarAmbiente}>
              Adicionar ambiente
            </Button>
          </div>
        </section>
      )}

      {vistorias.length >= 2 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-medium">Comparação entrada × saída</h2>
          {entradas.length === 0 || saidas.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Cadastre ao menos uma vistoria de entrada e uma de saída para comparar.
            </p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
                <div>
                  <label
                    className="mb-1 block text-xs text-muted-foreground"
                    htmlFor="comp-entrada"
                  >
                    Entrada
                  </label>
                  <select
                    id="comp-entrada"
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={compEntradaId}
                    onChange={(e) => setCompEntradaId(e.target.value)}
                  >
                    {entradas.map((v) => (
                      <option key={v.id} value={v.id}>
                        {fmtDataBR(v.data)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="comp-saida">
                    Saída
                  </label>
                  <select
                    id="comp-saida"
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={compSaidaId}
                    onChange={(e) => setCompSaidaId(e.target.value)}
                  >
                    {saidas.map((v) => (
                      <option key={v.id} value={v.id}>
                        {fmtDataBR(v.data)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {linhasComparacao.length > 0 && (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Ambiente / item</th>
                        <th className="px-3 py-2">Entrada ({fmtDataBR(compEntrada?.data)})</th>
                        <th className="px-3 py-2">Saída ({fmtDataBR(compSaida?.data)})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhasComparacao.map((l) => (
                        <tr
                          key={`${l.ambiente}-${l.item}`}
                          className={`border-t align-top ${l.piorou ? "bg-destructive/5" : ""}`}
                        >
                          <td className="px-3 py-2">
                            <div className="text-xs text-muted-foreground">{l.ambiente}</div>
                            <div className="font-medium">{l.item}</div>
                          </td>
                          <td className="px-3 py-2">
                            <CelulaComparacao item={l.entrada} signed={signed} />
                          </td>
                          <td className="px-3 py-2">
                            <CelulaComparacao item={l.saida} signed={signed} />
                            {l.piorou && (
                              <div className="mt-1 text-xs font-medium text-destructive">
                                Piorou em relação à entrada
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-xs text-muted-foreground print:hidden">
                Use "Imprimir" para gerar o relatório de vistoria em PDF pelo navegador.
              </p>
            </>
          )}
        </section>
      )}

      <ConfirmDialog />
    </div>
  );
}

function CelulaComparacao({
  item,
  signed,
}: {
  item: ItemVistoria | undefined;
  signed: Record<string, string>;
}) {
  if (!item) return <span className="text-muted-foreground">Não avaliado</span>;
  return (
    <div>
      <span className={`font-medium ${ESTADO_COR[item.estado]}`}>{ESTADO_LABEL[item.estado]}</span>
      {item.observacao && <p className="text-xs text-muted-foreground">{item.observacao}</p>}
      {item.fotos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {item.fotos.map((p) =>
            signed[p] ? (
              <img
                loading="lazy"
                decoding="async"
                key={p}
                src={signed[p]}
                alt={`${item.item} — ${item.ambiente}`}
                className="h-14 w-14 rounded object-cover"
              />
            ) : (
              <span key={p} className="h-14 w-14 rounded bg-muted" />
            ),
          )}
        </div>
      )}
    </div>
  );
}

function CadastroVistoria({
  inicial,
  onSalvar,
  onCancelar,
}: {
  inicial?: VistoriaRow;
  onSalvar: (d: z.infer<typeof cadastroSchema>) => Promise<boolean>;
  onCancelar: () => void;
}) {
  const [tipo, setTipo] = useState<string>(inicial?.tipo ?? "entrada");
  const [data, setData] = useState<string>(inicial?.data ?? new Date().toISOString().slice(0, 10));
  const [responsavel, setResponsavel] = useState(inicial?.responsavel ?? "");
  const [observacoes, setObservacoes] = useState(inicial?.observacoes ?? "");
  const [status, setStatus] = useState<string>(inicial?.status ?? "agendada");
  const [enviando, setEnviando] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = cadastroSchema.safeParse({ tipo, data, responsavel, observacoes, status });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Dados inválidos");
      return;
    }
    setEnviando(true);
    await onSalvar(parsed.data);
    setEnviando(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
      <div>
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="vis-tipo">
          Tipo
        </label>
        <select
          id="vis-tipo"
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
        >
          <option value="entrada">Entrada</option>
          <option value="saida">Saída</option>
          <option value="periodica">Periódica</option>
        </select>
      </div>
      <div>
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="vis-data">
          Data
        </label>
        <Input
          id="vis-data"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="vis-status">
          Status
        </label>
        <select
          id="vis-status"
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="agendada">Agendada</option>
          <option value="realizada">Realizada</option>
        </select>
      </div>
      <div>
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="vis-resp">
          Responsável
        </label>
        <Input
          id="vis-resp"
          maxLength={120}
          value={responsavel}
          onChange={(e) => setResponsavel(e.target.value)}
          placeholder="Quem fez a vistoria"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="mb-1 block text-xs text-muted-foreground" htmlFor="vis-obs">
          Observações
        </label>
        <textarea
          id="vis-obs"
          className="min-h-[72px] w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          maxLength={2000}
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
        />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={enviando}>
          {enviando ? "Salvando..." : inicial ? "Salvar alterações" : "Cadastrar vistoria"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
