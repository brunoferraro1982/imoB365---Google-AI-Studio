import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Building2, Home, Plus, ShieldCheck } from "lucide-react";
import { ContaCabecalho, ContaIcone } from "@/components/conta/ContaVisual";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { situacaoAnuncio, TIPO_LABEL, type AnuncioPayload } from "@/lib/proprietarioPublicacao";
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

  useEffect(() => {
    let ativo = true;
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
          "id,titulo,preco,finalidade,tipo,status,publicado,moderacao_status,moderacao_motivo,endereco_cidade,endereco_uf",
        )
        .eq("origem", "proprietario")
        .eq("proprietario_user_id", uid)
        .order("updated_at", { ascending: false });
      if (!ativo) return;
      if (!error) setItems((data ?? []) as ImovelLinha[]);
      setLoading(false);
    })();
    return () => {
      ativo = false;
    };
  }, []);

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

      <div className="mt-8">
        {loading ? (
          <p className="text-center text-sm text-muted-foreground">Carregando…</p>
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
                    {imovel.moderacao_status === "rejeitado" && imovel.moderacao_motivo ? (
                      <p className="mt-2 text-sm text-red-700 dark:text-red-300">
                        Motivo: {imovel.moderacao_motivo}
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
