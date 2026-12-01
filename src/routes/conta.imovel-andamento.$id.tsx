import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Circle, Clock, FileSignature } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { traduzirMotivoParaDono } from "@/lib/proprietarioModeracao";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/conta/imovel-andamento/$id")({
  head: () => ({ meta: [{ title: "Andamento do imóvel — imob365" }] }),
  component: AndamentoImovel,
});

type ImovelDono = {
  id: string;
  titulo: string;
  publicado: boolean;
  status: string;
  moderacao_status: string | null;
  moderacao_motivo: string | null;
};

type ContratoResumo = {
  id: string;
  numero: string;
  tipo: string;
  status: string;
  etapa_atual: string | null;
  imovel_id: string | null;
};

// Linguagem do proprietário: as etapas do contrato aparecem como andamento do imóvel.
// O módulo jurídico e seus nomes internos não são exibidos.
const ETAPAS_PROPRIETARIO: { chave: string; titulo: string; descricao: string }[] = [
  {
    chave: "captacao",
    titulo: "Cadastro do imóvel",
    descricao: "Recebemos os dados do seu imóvel.",
  },
  { chave: "analise", titulo: "Análise", descricao: "Conferimos as informações do imóvel." },
  {
    chave: "documentacao",
    titulo: "Documentação",
    descricao: "Reunimos os documentos necessários.",
  },
  {
    chave: "juridico",
    titulo: "Revisão de documentos",
    descricao: "Nossa equipe confere a documentação.",
  },
  { chave: "assinatura", titulo: "Assinatura", descricao: "Contrato pronto para assinatura." },
  { chave: "ativacao", titulo: "Contrato ativo", descricao: "O contrato está em vigor." },
  {
    chave: "financeiro",
    titulo: "Financeiro",
    descricao: "Cobranças e repasses em acompanhamento.",
  },
  { chave: "administracao", titulo: "Administração", descricao: "A imob365 administra o imóvel." },
  {
    chave: "encerramento",
    titulo: "Encerramento",
    descricao: "O ciclo do contrato foi concluído.",
  },
];

const STATUS_CONTRATO: Record<string, string> = {
  rascunho: "Em preparação",
  ativo: "Em vigor",
  encerrado: "Encerrado",
  cancelado: "Cancelado",
  rescindido: "Rescindido",
};

const STATUS_ANUNCIO: Record<string, string> = {
  rascunho: "Rascunho (ainda não enviado para análise)",
  em_analise: "Em análise",
  aprovado: "Aprovado e publicado",
  rejeitado: "Não aprovado",
  pausado: "Pausado",
};

function AndamentoImovel() {
  const { id } = Route.useParams();
  const { loading } = useAuth();
  const [imovel, setImovel] = useState<ImovelDono | null>(null);
  const [contratos, setContratos] = useState<ContratoResumo[] | null>(null);
  const [naoEncontrado, setNaoEncontrado] = useState(false);

  useEffect(() => {
    if (loading) return;
    let ativo = true;
    // RLS: o dono lê só os próprios imóveis (imoveis_proprietario_owner_read).
    supabase
      .from("imoveis")
      .select("id,titulo,publicado,status,moderacao_status,moderacao_motivo")
      .eq("id", id)
      .eq("origem", "proprietario")
      .maybeSingle()
      .then(({ data }) => {
        if (!ativo) return;
        if (!data) {
          setNaoEncontrado(true);
          return;
        }
        setImovel(data as ImovelDono);
      });
    supabase.rpc("public_meus_contratos").then(({ data }: any) => {
      if (!ativo) return;
      const lista = ((data ?? []) as ContratoResumo[]).filter((c) => c.imovel_id === id);
      setContratos(lista);
    });
    return () => {
      ativo = false;
    };
  }, [id, loading]);

  if (naoEncontrado) {
    return (
      <div>
        <p className="text-sm text-muted-foreground">Imóvel não encontrado.</p>
        <Link
          to={"/conta/meus-imoveis" as any}
          className="mt-3 inline-block text-sm text-primary hover:underline"
        >
          Voltar aos meus imóveis
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link
        to="/conta"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Painel
      </Link>

      <h1 className="text-3xl font-bold tracking-tight">{imovel?.titulo ?? "Carregando…"}</h1>

      {imovel && (
        <section className="mt-6 conta-vidro rounded-2xl p-6">
          <h2 className="text-sm font-semibold">Situação do anúncio</h2>
          <p className="mt-2 text-sm">
            {STATUS_ANUNCIO[imovel.moderacao_status ?? ""] ?? "Em andamento"}
          </p>
          {imovel.moderacao_status === "rejeitado" && imovel.moderacao_motivo && (
            <p className="mt-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              Motivo: {traduzirMotivoParaDono(imovel.moderacao_motivo)}
            </p>
          )}
        </section>
      )}

      <section className="mt-6 conta-vidro rounded-2xl p-6">
        <h2 className="text-sm font-semibold">Contrato</h2>
        {contratos === null && <p className="mt-2 text-sm text-muted-foreground">Carregando…</p>}
        {contratos !== null && contratos.length === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">
            Ainda não há contrato para este imóvel. Assim que houver, o andamento aparece aqui.
          </p>
        )}
        {contratos?.map((c) => (
          <div key={c.id} className="mt-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <FileSignature className="h-4 w-4 text-primary" />
              <span className="font-medium">Contrato {c.numero}</span>
              <span className="text-xs text-muted-foreground">
                · {STATUS_CONTRATO[c.status] ?? c.status}
              </span>
              <Link to="/conta/contratos" className="ml-auto text-xs text-primary hover:underline">
                Ver contratos
              </Link>
            </div>
            <ol className="mt-4 space-y-4">
              {linhaDoTempo(c.etapa_atual).map((etapa) => (
                <li key={etapa.chave} className="flex gap-3">
                  {etapa.situacao === "concluida" && (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  )}
                  {etapa.situacao === "atual" && (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  )}
                  {etapa.situacao === "pendente" && (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <div>
                    <p
                      className={cn(
                        "text-sm",
                        etapa.situacao === "pendente" ? "text-muted-foreground" : "font-medium",
                      )}
                    >
                      {etapa.titulo}
                      {etapa.situacao === "atual" && (
                        <span className="ml-2 text-xs text-primary">em andamento</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{etapa.descricao}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <p className="mt-6 text-xs text-muted-foreground">
        Dúvidas sobre este imóvel? Use Fale com a imob365, no menu da conta.
      </p>
    </div>
  );
}

function linhaDoTempo(etapaAtual: string | null) {
  const idxAtual = ETAPAS_PROPRIETARIO.findIndex((e) => e.chave === etapaAtual);
  return ETAPAS_PROPRIETARIO.map((e, i) => ({
    ...e,
    situacao:
      idxAtual < 0
        ? ("pendente" as const)
        : i < idxAtual
          ? ("concluida" as const)
          : i === idxAtual
            ? ("atual" as const)
            : ("pendente" as const),
  }));
}
