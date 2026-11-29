import { formatBRL } from "@/lib/format";
import type { ComprovanteAnual } from "@/lib/recibosLocacao.functions";

// Documento do comprovante anual de rendimentos (somente apresentação). Compartilhado
// entre a tela do gestor (/app/locacao/comprovante) e a do locador (/conta/contratos).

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

export function ComprovanteDocumento({ data }: { data: ComprovanteAnual }) {
  return (
    <>
      {data.locadores.map((loc) => (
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
                {c.divisao_nao_configurada ? (
                  <p className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800 print:border-gray-400 print:bg-white print:text-black">
                    Valor do contrato — divisão entre co-locadores não configurada.
                    {c.co_locadores.length > 0
                      ? ` Demais locadores: ${c.co_locadores.join(", ")}.`
                      : ""}
                  </p>
                ) : c.participacao_percentual !== null && c.participacao_percentual < 100 ? (
                  <p className="mb-2 text-xs text-muted-foreground print:text-gray-600">
                    Participação deste locador: {c.participacao_percentual}% do valor do contrato.
                  </p>
                ) : null}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-border text-xs uppercase text-muted-foreground print:text-gray-600">
                      <tr>
                        <th className="py-2 text-left">Mês</th>
                        <th className="py-2 text-right">
                          {c.deduzir_encargos
                            ? "Recebido bruto (aluguel + encargos incluídos)"
                            : "Recebido (aluguel + encargos incluídos)"}
                        </th>
                        {c.deduzir_encargos ? (
                          <>
                            <th className="py-2 text-right">Encargos pagos (descontados)</th>
                            <th className="py-2 text-right">Líquido do locador</th>
                          </>
                        ) : (
                          <th className="py-2 text-right">Encargos (informativo)</th>
                        )}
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
                          {c.deduzir_encargos ? (
                            <>
                              <td className="py-1.5 text-right">
                                {m.encargos_pagos > 0 ? `− ${formatBRL(m.encargos_pagos)}` : "—"}
                              </td>
                              <td className="py-1.5 text-right">
                                {m.recebido > 0 ? formatBRL(m.liquido) : "—"}
                              </td>
                            </>
                          ) : (
                            <td className="py-1.5 text-right">
                              {m.encargos > 0 ? formatBRL(m.encargos) : "—"}
                            </td>
                          )}
                          <td className="py-1.5 text-right">{m.pagamentos || "—"}</td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td className="py-2">Total do contrato</td>
                        <td className="py-2 text-right">{formatBRL(c.total_recebido)}</td>
                        {c.deduzir_encargos ? (
                          <>
                            <td className="py-2 text-right">
                              {`− ${formatBRL(c.total_encargos_pagos)}`}
                            </td>
                            <td className="py-2 text-right">{formatBRL(c.total_liquido)}</td>
                          </>
                        ) : (
                          <td className="py-2 text-right">{formatBRL(c.total_encargos)}</td>
                        )}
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
                  Total recebido{loc.contratos.some((c) => c.deduzir_encargos) ? " (bruto)" : ""}
                </p>
                <p className="text-lg font-bold">{formatBRL(loc.total_recebido)}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground print:text-gray-600">
                  {loc.contratos.some((c) => c.deduzir_encargos)
                    ? "Encargos pagos (descontados)"
                    : "Total de encargos (informativo)"}
                </p>
                <p className="text-lg font-bold">
                  {loc.contratos.some((c) => c.deduzir_encargos)
                    ? formatBRL(loc.contratos.reduce((s, c) => s + c.total_encargos_pagos, 0))
                    : formatBRL(loc.total_encargos)}
                </p>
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
            encargos marcados como "incluídos na cobrança do aluguel".
            {loc.contratos.some((c) => c.deduzir_encargos)
              ? " Esses encargos foram descontados do valor recebido pelo locador, conforme o contrato."
              : ""}{" "}
            Os demais encargos (condomínio, IPTU, seguro e taxas) são os previstos no contrato,
            apenas informativos, e não integram o valor recebido. Confira os valores com seu
            contador.
          </p>
        </article>
      ))}
    </>
  );
}
