import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { listarAnunciosProprietarioModeracao } from "@/lib/proprietarioModeracao.functions";
import { formatBRL, FINALIDADE_LABEL } from "@/lib/format";

export const Route = createFileRoute("/admin/proprietarios-moderacao")({
  component: AdminProprietariosModeracaoPage,
});

const STATUS_LABEL: Record<string, string> = {
  em_analise: "Em análise",
  aprovado: "Aprovado",
  rejeitado: "Rejeitado",
  pausado: "Pausado",
};

const STATUS_TONE: Record<string, string> = {
  em_analise: "bg-amber-100 text-amber-800",
  aprovado: "bg-emerald-100 text-emerald-800",
  rejeitado: "bg-rose-100 text-rose-800",
  pausado: "bg-slate-200 text-slate-800",
};

function formatarData(valor: string | null): string {
  if (!valor) return "—";
  return new Date(valor).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function AdminProprietariosModeracaoPage() {
  const fetchFn = useServerFn(listarAnunciosProprietarioModeracao);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-proprietarios-moderacao"],
    queryFn: () => fetchFn(),
  });

  return (
    <div className="space-y-6 p-4 md:p-8">
      <header className="flex items-start gap-3">
        <ShieldCheck className="mt-1 h-6 w-6 text-primary" />
        <div>
          <h1 className="text-2xl font-semibold">Moderação de anúncios de proprietários</h1>
          <p className="text-sm text-muted-foreground">
            Somente leitura. A moderação é automática: os anúncios em análise são revistos pelo
            cron, e os rejeitados mostram os motivos. Nenhuma ação manual por aqui.
          </p>
        </div>
      </header>

      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {error && (
        <p className="text-sm text-rose-600">
          Não foi possível carregar: {(error as Error).message}
        </p>
      )}

      {data && data.length === 0 && (
        <p className="text-sm text-muted-foreground">Nenhum anúncio em análise ou rejeitado.</p>
      )}

      {data && data.length > 0 && (
        <ClientOnly>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="p-3 font-medium">Anúncio</th>
                  <th className="p-3 font-medium">Cidade</th>
                  <th className="p-3 font-medium">Preço</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium">Motivos</th>
                  <th className="p-3 font-medium">Recebido em</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id} className="border-b border-border last:border-0 align-top">
                    <td className="p-3">
                      <div className="font-medium">{a.titulo}</div>
                      <div className="text-xs text-muted-foreground">
                        {FINALIDADE_LABEL[a.finalidade] ?? a.finalidade} · {a.id.slice(0, 8)}
                      </div>
                    </td>
                    <td className="p-3">
                      {a.cidade ?? "—"}
                      {a.uf ? `/${a.uf}` : ""}
                    </td>
                    <td className="p-3">{formatBRL(a.preco)}</td>
                    <td className="p-3">
                      <Badge className={STATUS_TONE[a.moderacao_status ?? ""] ?? ""}>
                        {STATUS_LABEL[a.moderacao_status ?? ""] ?? a.moderacao_status}
                      </Badge>
                    </td>
                    <td className="max-w-md p-3 text-xs">
                      {a.moderacao_motivo ? (
                        <span>{a.moderacao_motivo}</span>
                      ) : (
                        <span className="text-muted-foreground">
                          Aguardando a próxima análise automática
                        </span>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap">{formatarData(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ClientOnly>
      )}
    </div>
  );
}
