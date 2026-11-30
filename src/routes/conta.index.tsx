import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Heart,
  Bookmark,
  Calendar,
  MessageCircle,
  ArrowRight,
  Home,
  FileSignature,
  Info,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { listarFavoritoIds } from "@/lib/favoritos.functions";
import { listarBuscas } from "@/lib/buscas-salvas.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/conta/")({
  head: () => ({ meta: [{ title: "Minha conta — imob365" }] }),
  component: DashboardConta,
});

function DashboardConta() {
  const { profile, loading } = useAuth();
  if (loading) return null;
  if (profile?.tipo_usuario === "proprietario") return <DashboardProprietario />;
  return <DashboardCliente />;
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

  const nome = profile?.nome ?? "";
  const ativos = (imoveis ?? []).filter(
    (i) => i.publicado && i.status === "ativo" && i.moderacao_status === "aprovado",
  );
  const emAnalise = (imoveis ?? []).filter((i) => i.moderacao_status === "em_analise");
  const rejeitados = (imoveis ?? []).filter((i) => i.moderacao_status === "rejeitado");

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">
        Olá{nome ? `, ${nome.split(" ")[0]}` : ""}!
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Acompanhe seus anúncios, interessados e contratos.
      </p>

      <div className="mt-6 flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          Este imóvel é administrado pela imob365.{" "}
          <Link to="/termos" className="font-medium text-primary hover:underline">
            Ver os termos
          </Link>
        </p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <CardNumero
          to="/conta/meus-imoveis"
          icon={Home}
          label="Anúncios ativos"
          value={imoveis === null ? "…" : ativos.length}
        />
        <CardNumero
          to="/conta/meus-imoveis"
          icon={Home}
          label="Em análise"
          value={imoveis === null ? "…" : emAnalise.length}
        />
        <CardNumero
          to="/conta/meus-imoveis"
          icon={Home}
          label="Rejeitados"
          value={imoveis === null ? "…" : rejeitados.length}
        />
      </div>

      {rejeitados.length > 0 && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6">
          <h2 className="text-sm font-semibold">Anúncios não aprovados</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {rejeitados.map((i) => (
              <li key={i.id}>
                <Link
                  to="/conta/imovel-andamento/$id"
                  params={{ id: i.id } as any}
                  className="font-medium hover:underline"
                >
                  {i.titulo}
                </Link>
                {i.moderacao_motivo && (
                  <p className="text-xs text-destructive">Motivo: {i.moderacao_motivo}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Interessados recentes</h2>
            <Link to="/conta/interacoes" className="text-xs text-primary hover:underline">
              Ver tudo
            </Link>
          </div>
          {recentes.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhum interessado ainda.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {recentes.map((l) => (
                <li key={l.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {l.nome ?? "Interessado"} · {l.imovel_titulo}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(l.created_at).toLocaleDateString("pt-BR")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Contratos ativos</h2>
            <Link to="/conta/contratos" className="text-xs text-primary hover:underline">
              Ver todos
            </Link>
          </div>
          {contratosAtivos === null ? (
            <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>
          ) : contratosAtivos.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhum contrato ativo no momento.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {contratosAtivos.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <FileSignature className="h-4 w-4 text-primary" />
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

function CardNumero({
  to,
  icon: Icon,
  label,
  value,
}: {
  to: string;
  icon: typeof Home;
  label: string;
  value: number | string;
}) {
  return (
    <Link
      to={to as any}
      className="group rounded-xl border border-border bg-card p-5 transition hover:border-primary/30 hover:shadow-md"
    >
      <div className="flex items-center justify-between">
        <Icon className="h-5 w-5 text-primary" />
        <ArrowRight className="h-4 w-4 text-muted-foreground transition group-hover:translate-x-1" />
      </div>
      <p className="mt-3 text-3xl font-bold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </Link>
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

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">
        Olá{nome ? `, ${nome.split(" ")[0]}` : ""}!
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Acompanhe seus imóveis salvos, buscas e visitas.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card to="/conta/favoritos" icon={Heart} label="Favoritos" value={favoritos} />
        <Card to="/conta/buscas" icon={Bookmark} label="Buscas salvas" value={buscas} />
        <Card to="/conta/visitas" icon={Calendar} label="Visitas" value={visitas} />
        <Card to="/conta/chat" icon={MessageCircle} label="Conversas" value={conversas} />
      </div>

      <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <p className="text-sm text-muted-foreground">Procurando um imóvel novo?</p>
        <Link
          to="/buscar"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          Explorar imóveis disponíveis <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

function Card({
  to,
  icon: Icon,
  label,
  value,
}: {
  to: string;
  icon: typeof Heart;
  label: string;
  value: number;
}) {
  return (
    <Link
      to={to as any}
      className="group rounded-xl border border-border bg-card p-5 transition hover:shadow-md hover:border-primary/30"
    >
      <div className="flex items-center justify-between">
        <Icon className="h-5 w-5 text-primary" />
        <ArrowRight className="h-4 w-4 text-muted-foreground transition group-hover:translate-x-1" />
      </div>
      <p className="mt-3 text-3xl font-bold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </Link>
  );
}
