import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/format";
import { moduleGuard } from "@/lib/routeGuard";
import { getComprovanteAnual } from "@/lib/recibosLocacao.functions";

// O ano vai na query string (não é dado sensível). CPF/CNPJ nunca entra na URL:
// a leitura é feita por server function (POST) a partir do contrato.
export const Route = createFileRoute("/app/locacao/comprovante/$contratoId")({
  beforeLoad: moduleGuard("financeiro"),
  validateSearch: (search: Record<string, unknown>) => {
    const atual = new Date().getFullYear();
    const ano = Number(search.ano);
    return {
      ano: Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? ano : atual,
    };
  },
  head: () => ({ meta: [{ title: "Comprovante anual de rendimentos — imob365" }] }),
  component: ComprovanteAnualPage,
});

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function ComprovanteAnualPage() {
  const { contratoId } = Route.useParams();
  const { ano } = Route.useSearch();
  const navigate = useNavigate();
  const buscar = useServerFn(getComprovanteAnual);

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, i) => anoAtual - i);

  const { data, isLoading, error } = useQuery({
    queryKey: ["comprovante-anual", contratoId, ano],
    queryFn: () => buscar({ data: { contratoId, ano } }),
  });

  return (
    <div className="p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link
          to="/app/locacao"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Link>
        <div className="flex items-center gap-2">
          <select
            aria-label="Ano-calendário"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={ano}
            onChange={(e) =>
              navigate({
                to: "/app/locacao/comprovante/$contratoId",
                params: { contratoId },
                search: { ano: Number(e.target.value) },
              })
            }
          >
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => window.print()}
            disabled={!data}
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive print:hidden">
          {(error as Error).message}
        </div>
      )}

      {isLoading && <p className="text-sm text-muted-foreground">Carregando comprovante…</p>}

      {data && data.locadores.length === 0 && (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Nenhum locador identificado neste contrato. Cadastre o locador nas partes do contrato.
        </div>
      )}

      {data?.locadores.map((loc) => (
        <article
          key={`${loc.nome}-${loc.documento ?? ""}`}
          className="mx-auto mb-8 max-w-4xl rounded-xl border border-border bg-card p-8 text-sm print:border-0 print:bg-white print:p-0 print:text-black"
        >
          <header className="mb-6 border-b border-border pb-4">
            <h1 className="text-xl font-bold tracking-tight">
              Comprovante anual de rendimentos de locação — {data.ano}
            </h1>
            <p className="mt-1 text-muted-foreground print:text-gray-600">
              Locador: <strong className="text-foreground print:text-black">{loc.nome}</strong>
              {loc.documento ? ` · CPF/CNPJ ${loc.documento}` : ""}
            </p>
            <p className="mt-1 text-xs text-muted-foreground print:text-gray-600">
              Emitido em {new Date(`${data.emitido_em}T00:00:00`).toLocaleDateString("pt-BR")}
            </p>
          </header>

          {loc.contratos.length === 0 ? (
            <p className="text-muted-foreground">
              Nenhum pagamento de aluguel registrado em {data.ano} para este locador.
            </p>
          ) : (
            loc.contratos.map((c) => (
              <section key={c.contrato_id} className="mb-8">
                <h2 className="mb-2 font-semibold">
                  Contrato {c.numero ?? c.contrato_id.slice(0, 8)}
                  {c.imovel ? ` · ${c.imovel}` : ""}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-border text-xs uppercase text-muted-foreground print:text-gray-600">
                      <tr>
                        <th className="py-2 text-left">Mês</th>
                        <th className="py-2 text-right">Recebido (aluguel + encargos incluídos)</th>
                        <th className="py-2 text-right">Encargos (informativo)</th>
                        <th className="py-2 text-right">Pagamentos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.meses.map((m) => (
                        <tr key={m.mes} className="border-b border-border/60 last:border-0">
                          <td className="py-1.5">{MESES[m.mes - 1]}</td>
                          <td className="py-1.5 text-right">
                            {m.recebido > 0 ? formatBRL(m.recebido) : "—"}
                          </td>
                          <td className="py-1.5 text-right">
                            {m.encargos > 0 ? formatBRL(m.encargos) : "—"}
                          </td>
                          <td className="py-1.5 text-right">{m.pagamentos || "—"}</td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td className="py-2">Total do contrato</td>
                        <td className="py-2 text-right">{formatBRL(c.total_recebido)}</td>
                        <td className="py-2 text-right">{formatBRL(c.total_encargos)}</td>
                        <td className="py-2 text-right">
                          {c.meses.reduce((s, m) => s + m.pagamentos, 0)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}

          {loc.contratos.length > 0 && (
            <footer className="mt-4 grid gap-2 rounded-lg border border-border p-4 print:border-gray-400 sm:grid-cols-3">
              <div>
                <p className="text-xs uppercase text-muted-foreground print:text-gray-600">
                  Total recebido
                </p>
                <p className="text-lg font-bold">{formatBRL(loc.total_recebido)}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground print:text-gray-600">
                  Total de encargos (informativo)
                </p>
                <p className="text-lg font-bold">{formatBRL(loc.total_encargos)}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground print:text-gray-600">
                  Total líquido
                </p>
                <p className="text-lg font-bold">{formatBRL(loc.total_liquido)}</p>
              </div>
            </footer>
          )}

          <p className="mt-6 text-xs text-muted-foreground print:text-gray-600">
            Demonstrativo informativo gerado pela plataforma imob365 a partir dos pagamentos
            registrados. Não substitui o informe oficial de rendimentos. O valor recebido inclui os
            encargos marcados como "incluídos na cobrança do aluguel". Os demais encargos
            (condomínio, IPTU, seguro e taxas) são os previstos no contrato, apenas informativos, e
            não integram o valor recebido. Confira os valores com seu contador.
          </p>
        </article>
      ))}
    </div>
  );
}
