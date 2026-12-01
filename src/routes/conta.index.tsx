import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Heart,
  Bookmark,
  Calendar,
  MessageCircle,
  ArrowRight,
  ChevronRight,
  Home,
  FileSignature,
  Info,
  AlertTriangle,
  Plus,
  LayoutDashboard,
  Globe,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { ContaIcone, ContaVazio, type TomConta } from "@/components/conta/ContaVisual";
import { useServerFn } from "@tanstack/react-start";
import { listarFavoritoIds } from "@/lib/favoritos.functions";
import { listarBuscas } from "@/lib/buscas-salvas.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAnunciante } from "@/hooks/useAnunciante";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { traduzirMotivoParaDono } from "@/lib/proprietarioModeracao";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/conta/")({
  head: () => ({ meta: [{ title: "Minha conta — imob365" }] }),
  component: DashboardConta,
});

function DashboardConta() {
  const { loading, user, profile } = useAuth();
  const { anunciante, carregando } = useAnunciante();
  // Com usuário mas sem perfil ainda, não dá para decidir entre painel de cliente e de
  // anunciante: o tipo vem do perfil. Espera o perfil em vez de renderizar o errado.
  if (loading || carregando || (user && !profile)) return <PainelEsqueleto />;
  if (anunciante) return <DashboardProprietario />;
  return <DashboardCliente />;
}

/** Esqueleto simples enquanto a sessão e o tipo de conta carregam (evita tela em branco). */
function PainelEsqueleto() {
  return (
    <div className="space-y-10" aria-busy="true" aria-label="Carregando sua conta">
      <div className="space-y-3">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="conta-vidro space-y-3 rounded-2xl p-5">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="conta-vidro grid grid-cols-3 gap-4 rounded-2xl p-5">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    </div>
  );
}

type ImovelResumo = {
  id: string;
  titulo: string;
  publicado: boolean;
  status: string;
  moderacao_status: string | null;
  moderacao_motivo: string | null;
};
type Interessado = { id: string; imovel_titulo: string; created_at: string; nome: string | null };
type ContratoResumo = { id: string; numero: string; status: string; etapa_atual: string | null };

/** Etapas do anúncio, na ordem real do fluxo de moderação. */
const ETAPAS_ANUNCIO = ["Rascunho", "Análise", "No ar"] as const;

type Situacao = {
  label: string;
  badge: string;
  etapa: 0 | 1 | 2;
  falha: boolean;
};

function situacaoAnuncio(i: ImovelResumo): Situacao {
  if (i.moderacao_status === "rejeitado") {
    return {
      label: "Não aprovado",
      badge: "bg-destructive/10 text-destructive",
      etapa: 0,
      falha: true,
    };
  }
  if (i.moderacao_status === "em_analise") {
    return {
      label: "Em análise",
      badge: "bg-accent text-accent-foreground",
      etapa: 1,
      falha: false,
    };
  }
  if (i.moderacao_status === "aprovado") {
    const noAr = i.publicado && i.status === "ativo";
    return noAr
      ? { label: "No ar", badge: "bg-primary/15 text-primary", etapa: 2, falha: false }
      : {
          label: "Aprovado, fora do ar",
          badge: "bg-muted text-muted-foreground",
          etapa: 2,
          falha: false,
        };
  }
  return { label: "Rascunho", badge: "bg-muted text-muted-foreground", etapa: 0, falha: false };
}

type Passo = {
  key: string;
  titulo: string;
  detalhe: string;
  to: string;
  params?: Record<string, string>;
  urgente: boolean;
};

function DashboardProprietario() {
  const { profile } = useAuth();
  const [imoveis, setImoveis] = useState<ImovelResumo[] | null>(null);
  const [recentes, setRecentes] = useState<Interessado[]>([]);
  const [contratosAtivos, setContratosAtivos] = useState<ContratoResumo[] | null>(null);

  useEffect(() => {
    let ativo = true;
    // A RLS também libera imóveis aprovados de outros proprietários (vitrine
    // pública), então o painel filtra pelo dono, igual a conta.meus-imoveis.
    supabase.auth.getUser().then(async ({ data: userData }) => {
      const uid = userData.user?.id;
      if (!uid) {
        if (ativo) setImoveis([]);
        return;
      }
      const { data } = await supabase
        .from("imoveis")
        .select("id,titulo,publicado,status,moderacao_status,moderacao_motivo")
        .eq("origem", "proprietario")
        .eq("proprietario_user_id", uid)
        .order("created_at", { ascending: false })
        .limit(50);
      if (ativo) setImoveis((data ?? []) as ImovelResumo[]);
    });
    supabase.rpc("public_minhas_interacoes_imoveis").then(({ data }: any) => {
      if (ativo) setRecentes(((data?.interessados ?? []) as Interessado[]).slice(0, 5));
    });
    supabase.rpc("public_meus_contratos").then(({ data }: any) => {
      if (ativo)
        setContratosAtivos(((data ?? []) as ContratoResumo[]).filter((c) => c.status === "ativo"));
    });
    return () => {
      ativo = false;
    };
  }, []);

  const carregando = imoveis === null;
  const lista = imoveis ?? [];
  const nome = profile?.nome ?? "";
  const primeiroNome = nome.split(" ")[0];
  const ativos = lista.filter(
    (i) => i.publicado && i.status === "ativo" && i.moderacao_status === "aprovado",
  );
  const emAnalise = lista.filter((i) => i.moderacao_status === "em_analise");
  const rejeitados = lista.filter((i) => i.moderacao_status === "rejeitado");
  const rascunhos = lista.filter((i) => !i.moderacao_status || i.moderacao_status === "rascunho");

  // Próximos passos derivados do estado real dos anúncios (sem dado novo).
  const passos: Passo[] = [
    ...rejeitados.map<Passo>((i) => ({
      key: `rej-${i.id}`,
      titulo: `Corrigir e reenviar “${i.titulo}”`,
      detalhe: i.moderacao_motivo
        ? `Motivo: ${traduzirMotivoParaDono(i.moderacao_motivo)}`
        : "Veja o motivo e ajuste o anúncio.",
      to: "/conta/imovel-andamento/$id",
      params: { id: i.id },
      urgente: true,
    })),
    ...rascunhos.map<Passo>((i) => ({
      key: `ras-${i.id}`,
      titulo: `Enviar “${i.titulo}” para análise`,
      detalhe: "Ao enviar, você confirma seu CPF e aceita os termos do proprietário.",
      to: "/conta/imovel/$id",
      params: { id: i.id },
      urgente: false,
    })),
  ];
  if (!carregando && lista.length === 0) {
    passos.push({
      key: "primeiro",
      titulo: "Cadastre seu primeiro imóvel",
      detalhe: "Leva poucos minutos. Você pode salvar como rascunho e continuar depois.",
      to: "/conta/meus-imoveis",
      urgente: false,
    });
  }

  const anunciosRecentes = lista.slice(0, 5);

  return (
    <div className="space-y-10">
      <header className="flex items-start gap-4">
        <ContaIcone icon={LayoutDashboard} tamanho="lg" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Painel do anunciante
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
            {primeiroNome ? `Olá, ${primeiroNome}` : "Olá"}
          </h1>
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">
            Veja em que etapa está cada anúncio e o que ainda falta para colocá-lo no ar.
          </p>
        </div>
      </header>

      <p className="flex items-start gap-3 border-l-2 border-primary/50 pl-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span>
          Seus imóveis são administrados pela imob365.{" "}
          <Link
            to="/termos"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Ver os termos
          </Link>
        </span>
      </p>

      {/* Próximos passos */}
      {passos.length > 0 && (
        <section aria-labelledby="proximos-passos" className="space-y-3">
          <h2 id="proximos-passos" className="text-sm font-semibold">
            Próximos passos
          </h2>
          <ul className="divide-y divide-border overflow-hidden conta-vidro rounded-2xl">
            {passos.map((p) => (
              <li key={p.key}>
                <Link
                  to={p.to as any}
                  params={p.params as any}
                  className="group flex min-h-[56px] items-center gap-4 px-4 py-3 transition-colors hover:bg-white/40 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                      p.urgente
                        ? "bg-destructive/10 text-destructive"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {p.urgente ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.titulo}</span>
                    <span className="block text-xs text-muted-foreground">{p.detalhe}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Resumo dos anúncios: uma faixa só, sem três cartões soltos */}
      <section aria-label="Resumo dos anúncios">
        <dl className="grid grid-cols-3 divide-x divide-border overflow-hidden conta-vidro rounded-2xl">
          <ResumoCelula
            icon={Globe}
            label="No ar"
            value={carregando ? "–" : ativos.length}
            to="/conta/meus-imoveis"
          />
          <ResumoCelula
            icon={Clock}
            tom="ambar"
            label="Em análise"
            value={carregando ? "–" : emAnalise.length}
            to="/conta/meus-imoveis"
          />
          <ResumoCelula
            icon={AlertTriangle}
            tom="neutro"
            label="Não aprovados"
            value={carregando ? "–" : rejeitados.length}
            to="/conta/meus-imoveis"
            alerta={rejeitados.length > 0}
          />
        </dl>
      </section>

      {/* Anúncios com a etapa atual de cada um */}
      <section aria-labelledby="meus-anuncios" className="space-y-3">
        <div className="flex items-end justify-between gap-4">
          <h2 id="meus-anuncios" className="text-sm font-semibold">
            Seus anúncios
          </h2>
          {lista.length > 0 && (
            <Link
              to="/conta/meus-imoveis"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline"
            >
              Ver todos
            </Link>
          )}
        </div>

        {carregando ? (
          <p className="conta-vidro rounded-2xl p-6 text-sm text-muted-foreground">
            Carregando anúncios…
          </p>
        ) : lista.length === 0 ? (
          <ContaVazio
            icon={Home}
            tom="primary"
            titulo="Nenhum imóvel cadastrado ainda"
            texto="Cadastre um imóvel para ele passar pela análise da imob365 e ir ao ar."
          >
            <Button asChild className="min-h-[44px]">
              <Link to="/conta/meus-imoveis">
                <Plus className="mr-1.5 h-4 w-4" />
                Cadastrar imóvel
              </Link>
            </Button>
          </ContaVazio>
        ) : (
          <ul className="divide-y divide-border overflow-hidden conta-vidro rounded-2xl">
            {anunciosRecentes.map((i) => {
              const s = situacaoAnuncio(i);
              return (
                <li key={i.id}>
                  <Link
                    to={
                      i.moderacao_status === "rejeitado"
                        ? ("/conta/imovel-andamento/$id" as any)
                        : ("/conta/meus-imoveis" as any)
                    }
                    params={i.moderacao_status === "rejeitado" ? ({ id: i.id } as any) : undefined}
                    className="group grid gap-3 px-4 py-4 transition-colors hover:bg-white/40 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-medium">{i.titulo}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                            s.badge,
                          )}
                        >
                          {s.label}
                        </span>
                      </div>
                      {i.moderacao_status === "rejeitado" && i.moderacao_motivo && (
                        <p className="text-xs text-destructive">
                          Motivo: {traduzirMotivoParaDono(i.moderacao_motivo)}
                        </p>
                      )}
                    </div>
                    <EtapasAnuncio situacao={s} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="conta-vidro rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Interessados recentes</h2>
            <Link
              to="/conta/interacoes"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline"
            >
              Ver tudo
            </Link>
          </div>
          {recentes.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Ainda não há interessados. Eles aparecem aqui assim que entrarem em contato.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-sm">
              {recentes.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{l.nome ?? "Interessado"}</span>
                    <span className="text-muted-foreground"> · {l.imovel_titulo}</span>
                  </span>
                  <time className="shrink-0 text-xs text-muted-foreground" dateTime={l.created_at}>
                    {new Date(l.created_at).toLocaleDateString("pt-BR")}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="conta-vidro rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Contratos ativos</h2>
            <Link
              to="/conta/contratos"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-primary hover:underline"
            >
              Ver todos
            </Link>
          </div>
          {contratosAtivos === null ? (
            <p className="mt-2 text-sm text-muted-foreground">Carregando…</p>
          ) : contratosAtivos.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nenhum contrato ativo no momento.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-sm">
              {contratosAtivos.map((c) => (
                <li key={c.id} className="flex items-center gap-2.5 py-2.5">
                  <FileSignature className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  Contrato {c.numero}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function ResumoCelula({
  label,
  value,
  to,
  alerta = false,
  icon,
  tom = "primary",
}: {
  label: string;
  value: number | string;
  to: string;
  alerta?: boolean;
  icon?: LucideIcon;
  tom?: TomConta;
}) {
  return (
    <div className="min-w-0">
      <Link
        to={to as any}
        className="group flex min-h-[88px] flex-col justify-between gap-2 p-4 transition-colors hover:bg-white/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring dark:hover:bg-white/5 sm:p-5"
      >
        <dt className="flex items-center gap-2 text-xs text-muted-foreground">
          {icon && <ContaIcone icon={icon} tom={tom} tamanho="sm" />}
          {label}
        </dt>
        <dd
          className={cn(
            "font-display text-3xl font-bold tabular-nums tracking-[-0.02em]",
            alerta && "text-destructive",
          )}
        >
          {value}
        </dd>
      </Link>
    </div>
  );
}

/** Trilha de três etapas: mostra onde o anúncio está no fluxo real de moderação. */
function EtapasAnuncio({ situacao }: { situacao: Situacao }) {
  return (
    <ol
      aria-label={`Etapa atual: ${ETAPAS_ANUNCIO[situacao.etapa]}`}
      className="grid grid-cols-3 gap-1.5"
    >
      {ETAPAS_ANUNCIO.map((nome, idx) => {
        const feito = idx <= situacao.etapa;
        const atual = idx === situacao.etapa;
        return (
          <li key={nome} className="min-w-0 space-y-1.5">
            <span
              aria-hidden
              className={cn(
                "block h-1 rounded-full",
                feito
                  ? situacao.falha && idx === 0
                    ? "bg-destructive"
                    : "bg-primary"
                  : "bg-border",
              )}
            />
            <span
              className={cn(
                "block truncate text-[11px]",
                atual ? "font-medium text-foreground" : "text-muted-foreground",
              )}
            >
              {nome}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function DashboardCliente() {
  const { user, profile } = useAuth();
  const listarIds = useServerFn(listarFavoritoIds);
  const listarBuscasFn = useServerFn(listarBuscas);
  const [favoritos, setFavoritos] = useState<number>(0);
  const [buscas, setBuscas] = useState<number>(0);
  const [visitas, setVisitas] = useState<number>(0);
  const [conversas, setConversas] = useState<number>(0);

  useEffect(() => {
    if (!user) return;
    listarIds()
      .then((r) => setFavoritos((r.ids ?? []).length))
      .catch(() => {});
    listarBuscasFn()
      .then((r) => setBuscas((r.buscas ?? []).length))
      .catch(() => {});
    supabase.rpc("public_minhas_visitas").then(({ data }: any) => setVisitas((data ?? []).length));
    supabase
      .from("chat_conversations")
      .select("id", { count: "exact", head: true })
      .eq("interessado_user_id", user.id)
      .then(({ count }) => setConversas(count ?? 0));
  }, [user, listarIds, listarBuscasFn]);

  const nome = profile?.nome ?? user?.email ?? "";
  const primeiroNome = nome.split(" ")[0];

  return (
    <div className="space-y-10">
      <header className="flex items-start gap-4">
        <ContaIcone icon={LayoutDashboard} tamanho="lg" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Sua conta
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
            {primeiroNome ? `Olá, ${primeiroNome}` : "Olá"}
          </h1>
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">
            Acompanhe seus imóveis salvos, buscas, visitas e conversas.
          </p>
        </div>
      </header>

      <section aria-label="Resumo da conta">
        <dl className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden conta-vidro rounded-2xl sm:grid-cols-4 sm:divide-y-0">
          <ResumoCelula
            icon={Heart}
            tom="primary"
            label="Favoritos"
            value={favoritos}
            to="/conta/favoritos"
          />
          <ResumoCelula
            icon={Bookmark}
            tom="azul"
            label="Buscas salvas"
            value={buscas}
            to="/conta/buscas"
          />
          <ResumoCelula
            icon={Calendar}
            tom="ambar"
            label="Visitas"
            value={visitas}
            to="/conta/visitas"
          />
          <ResumoCelula
            icon={MessageCircle}
            tom="azul"
            label="Conversas"
            value={conversas}
            to="/conta/chat"
          />
        </dl>
      </section>

      <section className="flex flex-col gap-4 conta-vidro rounded-2xl border-dashed p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <p className="font-display text-lg font-semibold">Procurando um imóvel novo?</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Busque por bairro, preço e tipo, e salve a busca para ser avisado.
          </p>
        </div>
        <Button asChild className="min-h-[44px] shrink-0">
          <Link to="/buscar">
            Explorar imóveis
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Link>
        </Button>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Atalho
          to="/conta/favoritos"
          icon={Heart}
          titulo="Favoritos"
          texto="Imóveis que você guardou para rever."
        />
        <Atalho
          to="/conta/chat"
          icon={MessageCircle}
          tom="azul"
          titulo="Conversas"
          texto="Fale com o corretor responsável."
        />
        <Atalho
          to="/conta/visitas"
          icon={Calendar}
          tom="ambar"
          titulo="Visitas"
          texto="Acompanhe as visitas agendadas."
        />
        <Atalho
          to="/conta/buscas"
          icon={Bookmark}
          tom="azul"
          titulo="Buscas salvas"
          texto="Receba avisos de imóveis novos."
        />
      </div>
    </div>
  );
}

function Atalho({
  to,
  icon: Icon,
  tom = "primary",
  titulo,
  texto,
}: {
  to: string;
  icon: LucideIcon;
  tom?: TomConta;
  titulo: string;
  texto: string;
}) {
  return (
    <Link
      to={to as any}
      className="group flex min-h-[64px] items-center gap-4 conta-vidro rounded-2xl p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ContaIcone icon={Icon} tom={tom} />
      {/* ícone de seção em tile de vidro */}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="block truncate text-xs text-muted-foreground">{texto}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
    </Link>
  );
}
