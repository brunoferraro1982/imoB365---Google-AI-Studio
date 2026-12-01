import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Building2, Clock, Home, Plus, ShieldCheck } from "lucide-react";
import { formatarPrazoRascunho, tempoRestanteRascunho } from "@/lib/rascunhoCliente";
import { ContaCabecalho, ContaIcone } from "@/components/conta/ContaVisual";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { situacaoAnuncio, TIPO_LABEL, type AnuncioPayload } from "@/lib/proprietarioPublicacao";
import { traduzirMotivoParaDono } from "@/lib/proprietarioModeracao";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/conta/meus-imoveis")({
  head: () => ({ meta: [{ title: "Meus imóveis — imob365" }] }),
  component: MeusImoveisPage,
});

type ImovelLinha = {
  id: string;
  titulo: string;
  preco: number;
  finalidade: AnuncioPayload["finalidade"];
  tipo: AnuncioPayload["tipo"];
  status: string;
  publicado: boolean;
  moderacao_status: string | null;
  moderacao_motivo: string | null;
  endereco_cidade: string | null;
  endereco_uf: string | null;
  // Prazo do rascunho de cliente (migração 20261231340000). Ainda fora de types.ts.
  rascunho_expira_em: string | null;
};

const TOM: Record<string, string> = {
  neutro: "bg-muted text-muted-foreground",
  info: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200",
  ok: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  erro: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function MeusImoveisPage() {
  const [items, setItems] = useState<ImovelLinha[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    setLoading(true);
    setErro(false);
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) {
        if (ativo) setLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("imoveis")
        .select(
          "id,titulo,preco,finalidade,tipo,status,publicado,moderacao_status,moderacao_motivo,endereco_cidade,endereco_uf,rascunho_expira_em",
        )
        .eq("origem", "proprietario")
        .eq("proprietario_user_id", uid)
        .order("updated_at", { ascending: false });
      if (!ativo) return;
      if (error) {
        setErro(true);
      } else {
        // rascunho_expira_em ainda fora de types.ts: cast explícito.
        setItems((data ?? []) as unknown as ImovelLinha[]);
      }
      setLoading(false);
    })().catch(() => {
      if (!ativo) return;
      setErro(true);
      setLoading(false);
    });
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-6 w-6 text-primary" />
          <ContaCabecalho icon={Home} tom="primary" titulo="Meus imóveis" />
        </div>
        <Link to="/conta/imovel/$id" params={{ id: "novo" }}>
          <Button>
            <Plus className="mr-1 h-4 w-4" /> Anunciar imóvel
          </Button>
        </Link>
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <p className="text-sm">
          <strong>Administrado pela imob365.</strong> A imob365 cuida da divulgação, do atendimento
          e da negociação do seu imóvel. Você pode publicar até 2 imóveis ao mesmo tempo e pausar o
          anúncio quando quiser.
        </p>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        A análise é automática. Você recebe o resultado aqui em Meus imóveis.
      </p>

      <div className="mt-8">
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Carregando seus imóveis">
            {[0, 1, 2].map((k) => (
              <div key={k} className="conta-vidro rounded-2xl p-4">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="mt-3 h-3 w-3/5" />
              </div>
            ))}
          </div>
        ) : erro ? (
          <div className="conta-vidro flex flex-col items-center gap-4 rounded-2xl px-6 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar seus imóveis agora.
            </p>
            <Button variant="outline" onClick={() => setTentativa((n) => n + 1)}>
              Tentar de novo
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="conta-vidro flex flex-col items-center gap-4 rounded-2xl border-dashed px-6 py-14 text-center">
            <ContaIcone icon={Home} tom="primary" tamanho="xl" />
            <p className="text-sm text-muted-foreground">Você ainda não anunciou nenhum imóvel.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((imovel) => {
              const situacao = situacaoAnuncio(imovel);
              return (
                <li key={imovel.id}>
                  <Link
                    to="/conta/imovel/$id"
                    params={{ id: imovel.id }}
                    className="block conta-vidro rounded-2xl p-4 transition hover:border-primary/50"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{imovel.titulo}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {TIPO_LABEL[imovel.tipo]} ·{" "}
                          {imovel.finalidade === "venda" ? "Venda" : "Aluguel"} ·{" "}
                          {brl(Number(imovel.preco))}
                          {imovel.endereco_cidade ? ` · ${imovel.endereco_cidade}` : ""}
                          {imovel.endereco_uf ? `/${imovel.endereco_uf}` : ""}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-medium",
                          TOM[situacao.tom],
                        )}
                      >
                        {situacao.label}
                      </span>
                    </div>
                    {imovel.moderacao_status === "rascunho" && imovel.rascunho_expira_em ? (
                      <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-200">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Rascunho: aceite os Termos do Proprietário até{" "}
                          {formatarPrazoRascunho(imovel.rascunho_expira_em)} (faltam{" "}
                          {tempoRestanteRascunho(imovel.rascunho_expira_em)}), ou ele será excluído
                          automaticamente.
                        </span>
                      </p>
                    ) : null}
                    {imovel.moderacao_status === "rejeitado" && imovel.moderacao_motivo ? (
                      <p className="mt-2 text-sm text-red-700 dark:text-red-300">
                        Motivo: {traduzirMotivoParaDono(imovel.moderacao_motivo)}
                      </p>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
