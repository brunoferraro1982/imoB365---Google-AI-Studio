import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getRelatorioVendas,
  getRelatorioPerformance,
  getRelatorioLocacao,
  getRelatorioDre,
} from "@/lib/relatoriosAbas.functions";
import { formatBRL } from "@/lib/format";
import { toCsv } from "@/lib/csv";
import { periodoValido } from "@/lib/relatoriosPeriodo";
import { ExportarCsvButton, EstadoVazio, PeriodoFiltro } from "./RelatorioFiltros";
import { useFiltrosRelatorio } from "./useFiltrosRelatorio";

function brData(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function mesRotulo(ym: string): string {
  const [y, m] = ym.split("-");
  return `${m}/${y}`;
}

function KpiMini({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Carregando() {
  return <div className="mt-6 text-sm text-muted-foreground">Carregando...</div>;
}

function ErroBloco({ error }: { error: unknown }) {
  return (
    <div className="mt-6 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
      {(error as Error).message}
    </div>
  );
}

function Tabela({
  cabecalho,
  linhas,
  alinhadaDireita,
}: {
  cabecalho: string[];
  linhas: (string | number)[][];
  alinhadaDireita?: Set<number>;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
          <tr>
            {cabecalho.map((c, i) => (
              <th
                key={i}
                className={`px-3 py-2 font-medium ${alinhadaDireita?.has(i) ? "text-right" : ""}`}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, r) => (
            <tr key={r} className="border-t border-border">
              {linha.map((cel, i) => (
                <td
                  key={i}
                  className={`px-3 py-2 ${alinhadaDireita?.has(i) ? "text-right tabular-nums" : ""}`}
                >
                  {typeof cel === "number" ? formatBRL(cel) : cel}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const pct = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;

/* ------------------------------------------------------------------ */
/* 1. Vendas e Comissões                                               */
/* ------------------------------------------------------------------ */

export function AbaVendas() {
  const { periodo, setPeriodo, corretorId, setCorretorId } = useFiltrosRelatorio();
  const fetchFn = useServerFn(getRelatorioVendas);
  const valido = periodoValido(periodo);
  const { data, isLoading, error } = useQuery({
    queryKey: ["relatorio-vendas", periodo, corretorId],
    enabled: valido,
    queryFn: () => fetchFn({ data: { ...periodo, corretorId } }),
  });

  const cabecalho = ["Contrato", "Data", "Imóvel", "Corretor", "Valor", "Comissão"];
  const linhasCsv = (): (string | number | null)[][] =>
    (data?.contratos ?? []).map((c) => [
      c.numero ?? "",
      brData(c.data),
      c.imovel,
      c.corretor,
      c.valor,
      c.comissao,
    ]);

  return (
    <div className="mt-6 space-y-6">
      <PeriodoFiltro
        periodo={periodo}
        onChange={setPeriodo}
        corretores={data?.corretores ?? []}
        corretorId={corretorId}
        onCorretorChange={setCorretorId}
      />
      {error && <ErroBloco error={error} />}
      {isLoading || !data ? (
        valido ? (
          <Carregando />
        ) : null
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMini
              label="Vendas fechadas"
              value={String(data.resumo.vendas_qtd)}
              hint={formatBRL(data.resumo.vendas_valor)}
            />
            <KpiMini label="Ticket médio" value={formatBRL(data.resumo.ticket_medio)} />
            <KpiMini
              label="Comissões do período"
              value={formatBRL(data.resumo.comissao_total)}
              hint="Por data de pagamento ou previsão"
            />
            <KpiMini
              label="Pagas × a pagar"
              value={formatBRL(data.resumo.comissao_paga)}
              hint={`A pagar: ${formatBRL(data.resumo.comissao_a_pagar)}`}
            />
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Contratos de venda fechados</h2>
            <ExportarCsvButton
              nomeBase="vendas_comissoes"
              periodo={periodo}
              disabled={!data.contratos.length}
              gerar={() => toCsv(cabecalho, linhasCsv())}
            />
          </div>
          {data.contratos.length === 0 ? (
            <EstadoVazio texto="Nenhuma venda fechada neste período." />
          ) : (
            <Tabela
              cabecalho={cabecalho}
              alinhadaDireita={new Set([4, 5])}
              linhas={data.contratos.map((c) => [
                c.numero ?? "—",
                brData(c.data),
                c.imovel,
                c.corretor,
                c.valor,
                c.comissao,
              ])}
            />
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Performance de Corretores                                        */
/* ------------------------------------------------------------------ */

export function AbaPerformance() {
  const { periodo, setPeriodo, corretorId, setCorretorId } = useFiltrosRelatorio();
  const fetchFn = useServerFn(getRelatorioPerformance);
  const valido = periodoValido(periodo);
  const { data, isLoading, error } = useQuery({
    queryKey: ["relatorio-performance", periodo, corretorId],
    enabled: valido,
    queryFn: () => fetchFn({ data: { ...periodo, corretorId } }),
  });

  const cabecalho = [
    "Corretor",
    "Ativo",
    "Leads",
    "Leads ganhos",
    "Visitas realizadas",
    "Vendas",
    "Valor vendido",
    "Comissão",
  ];
  const linhas = data?.linhas ?? [];
  const temAtividade = linhas.some(
    (l) => l.leads || l.visitas_realizadas || l.vendas_qtd || l.comissao,
  );

  return (
    <div className="mt-6 space-y-6">
      <PeriodoFiltro
        periodo={periodo}
        onChange={setPeriodo}
        corretores={data?.corretores ?? []}
        corretorId={corretorId}
        onCorretorChange={setCorretorId}
      />
      {error && <ErroBloco error={error} />}
      {isLoading || !data ? (
        valido ? (
          <Carregando />
        ) : null
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Ranking por corretor</h2>
            <ExportarCsvButton
              nomeBase="performance_corretores"
              periodo={periodo}
              disabled={!linhas.length}
              gerar={() =>
                toCsv(
                  cabecalho,
                  linhas.map((l) => [
                    l.corretor,
                    l.ativo ? "Sim" : "Não",
                    l.leads,
                    l.leads_ganhos,
                    l.visitas_realizadas,
                    l.vendas_qtd,
                    l.vendas_valor,
                    l.comissao,
                  ]),
                )
              }
            />
          </div>
          {linhas.length === 0 ? (
            <EstadoVazio texto="Nenhum corretor cadastrado na imobiliária." />
          ) : !temAtividade ? (
            <EstadoVazio texto="Nenhuma atividade de corretores no período selecionado." />
          ) : (
            <Tabela
              cabecalho={cabecalho}
              alinhadaDireita={new Set([2, 3, 4, 5, 6, 7])}
              linhas={linhas.map((l) => [
                l.corretor,
                l.ativo ? "Sim" : "Não",
                l.leads,
                l.leads_ganhos,
                l.visitas_realizadas,
                l.vendas_qtd,
                l.vendas_valor,
                l.comissao,
              ])}
            />
          )}
          <p className="text-xs text-muted-foreground">
            Leads e visitas são datados pela criação e pela data da visita. Vendas e comissões
            seguem a mesma regra da aba Vendas e Comissões.
          </p>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Locação                                                          */
/* ------------------------------------------------------------------ */

export function AbaLocacao() {
  const { periodo, setPeriodo, corretorId, setCorretorId } = useFiltrosRelatorio();
  const fetchFn = useServerFn(getRelatorioLocacao);
  const valido = periodoValido(periodo);
  const { data, isLoading, error } = useQuery({
    queryKey: ["relatorio-locacao", periodo, corretorId],
    enabled: valido,
    queryFn: () => fetchFn({ data: { ...periodo, corretorId } }),
  });

  const cabecalho = [
    "Mês",
    "Aluguel recebido",
    "Inadimplência",
    "Repasse previsto",
    "Repassado",
    "Taxa de administração",
  ];
  const meses = data?.meses ?? [];
  const semDados =
    !!data &&
    data.resumo.aluguel_recebido === 0 &&
    data.resumo.inadimplencia_valor === 0 &&
    data.resumo.repasse_previsto === 0;

  return (
    <div className="mt-6 space-y-6">
      <PeriodoFiltro
        periodo={periodo}
        onChange={setPeriodo}
        corretores={data?.corretores ?? []}
        corretorId={corretorId}
        onCorretorChange={setCorretorId}
      />
      {error && <ErroBloco error={error} />}
      {isLoading || !data ? (
        valido ? (
          <Carregando />
        ) : null
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMini label="Aluguel recebido" value={formatBRL(data.resumo.aluguel_recebido)} />
            <KpiMini
              label="Inadimplência"
              value={formatBRL(data.resumo.inadimplencia_valor)}
              hint={`${data.resumo.inadimplencia_qtd} parcela(s) · ${pct(data.resumo.inadimplencia_pct)} do vencido`}
            />
            <KpiMini
              label="Repasses previstos"
              value={formatBRL(data.resumo.repasse_previsto)}
              hint={`Repassado: ${formatBRL(data.resumo.repassado)} · A repassar: ${formatBRL(data.resumo.a_repassar)}`}
            />
            <KpiMini
              label="Taxa de administração"
              value={formatBRL(data.resumo.taxa_administracao)}
            />
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Evolução mensal</h2>
            <ExportarCsvButton
              nomeBase="locacao"
              periodo={periodo}
              disabled={!meses.length}
              gerar={() =>
                toCsv(
                  cabecalho,
                  meses.map((m) => [
                    mesRotulo(m.mes),
                    m.aluguel_recebido,
                    m.inadimplencia,
                    m.repasse_previsto,
                    m.repassado,
                    m.taxa_administracao,
                  ]),
                )
              }
            />
          </div>
          {semDados ? (
            <EstadoVazio texto="Nenhum aluguel, parcela ou repasse de locação no período." />
          ) : (
            <Tabela
              cabecalho={cabecalho}
              alinhadaDireita={new Set([1, 2, 3, 4, 5])}
              linhas={meses.map((m) => [
                mesRotulo(m.mes),
                m.aluguel_recebido,
                m.inadimplencia,
                m.repasse_previsto,
                m.repassado,
                m.taxa_administracao,
              ])}
            />
          )}
          <p className="text-xs text-muted-foreground">
            Aluguel recebido: parcelas pagas no período (data de pagamento). Inadimplência: parcelas
            vencidas no período e não pagas. Repasses: pelo mês de referência.
          </p>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. DRE simplificada                                                 */
/* ------------------------------------------------------------------ */

export function AbaDre() {
  const { periodo, setPeriodo } = useFiltrosRelatorio();
  const fetchFn = useServerFn(getRelatorioDre);
  const valido = periodoValido(periodo);
  const { data, isLoading, error } = useQuery({
    queryKey: ["relatorio-dre", periodo],
    enabled: valido,
    queryFn: () => fetchFn({ data: { ...periodo } }),
  });

  const cabecalho = ["Tipo", "Conta", ...(data?.meses ?? []).map(mesRotulo), "Total"];
  const vazio = !!data && data.receitas.length === 0 && data.despesas.length === 0;

  const linhasCsv = (): (string | number)[][] => {
    if (!data) return [];
    const linhaTotal = (rotulo: string, tipo: string, valores: number[], total: number) => [
      tipo,
      rotulo,
      ...valores,
      total,
    ];
    return [
      ...data.receitas.map((l) => ["Receita", l.conta, ...l.valores, l.total]),
      linhaTotal("Total de receitas", "Receita", data.totais.receitas, data.total.receitas),
      ...data.despesas.map((l) => ["Despesa", l.conta, ...l.valores, l.total]),
      linhaTotal("Total de despesas", "Despesa", data.totais.despesas, data.total.despesas),
      linhaTotal("Resultado", "Resultado", data.totais.resultado, data.total.resultado),
    ];
  };

  return (
    <div className="mt-6 space-y-6">
      <PeriodoFiltro periodo={periodo} onChange={setPeriodo} />
      {error && <ErroBloco error={error} />}
      {isLoading || !data ? (
        valido ? (
          <Carregando />
        ) : null
      ) : vazio ? (
        <EstadoVazio texto="Nenhum lançamento financeiro com vencimento no período." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <KpiMini label="Receitas" value={formatBRL(data.total.receitas)} />
            <KpiMini label="Despesas" value={formatBRL(data.total.despesas)} />
            <KpiMini
              label="Resultado"
              value={formatBRL(data.total.resultado)}
              hint={
                data.total.receitas > 0
                  ? `Margem: ${pct((data.total.resultado / data.total.receitas) * 100)}`
                  : undefined
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Receitas × despesas por mês</h2>
            <ExportarCsvButton
              nomeBase="dre"
              periodo={periodo}
              gerar={() => toCsv(cabecalho, linhasCsv())}
            />
          </div>
          <Tabela
            cabecalho={cabecalho}
            alinhadaDireita={
              new Set(data.meses.map((_, i) => i + 2).concat([data.meses.length + 2]))
            }
            linhas={[
              ...data.receitas.map((l) => [
                l.tipo === "receita" ? "Receita" : "Despesa",
                l.conta,
                ...l.valores,
                l.total,
              ]),
              ["Receita", "Total de receitas", ...data.totais.receitas, data.total.receitas],
              ...data.despesas.map((l) => ["Despesa", l.conta, ...l.valores, l.total]),
              ["Despesa", "Total de despesas", ...data.totais.despesas, data.total.despesas],
              ["Resultado", "Resultado do período", ...data.totais.resultado, data.total.resultado],
            ]}
          />
          <p className="text-xs text-muted-foreground">
            Regime de competência: cada lançamento entra no mês do vencimento (cancelados ficam de
            fora). Lançamentos sem plano de contas aparecem como "Não classificado". Esta aba não
            filtra por corretor, pois o DRE é da imobiliária.
          </p>
        </>
      )}
    </div>
  );
}
