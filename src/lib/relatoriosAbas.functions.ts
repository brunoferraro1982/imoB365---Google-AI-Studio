import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

/* ------------------------------------------------------------------ */
/* Entrada                                                             */
/* ------------------------------------------------------------------ */

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const TRES_ANOS_DIAS = 366 * 3;

const periodoInput = z
  .object({
    dataInicio: z.string().regex(DATA_ISO, "Data inicial inválida"),
    dataFim: z.string().regex(DATA_ISO, "Data final inválida"),
    corretorId: z.string().uuid().nullable().optional(),
  })
  .superRefine((d, ctx) => {
    const ini = Date.parse(d.dataInicio);
    const fim = Date.parse(d.dataFim);
    if (Number.isNaN(ini) || Number.isNaN(fim)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dataFim"], message: "Data inválida" });
      return;
    }
    if (fim < ini) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dataFim"],
        message: "A data final deve ser igual ou posterior à inicial",
      });
    }
    if ((fim - ini) / 86400000 > TRES_ANOS_DIAS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dataFim"],
        message: "O período máximo é de 3 anos",
      });
    }
  });

export type PeriodoInput = z.infer<typeof periodoInput>;

/* ------------------------------------------------------------------ */
/* Tipos de saída                                                      */
/* ------------------------------------------------------------------ */

export type CorretorOpcao = { id: string; nome: string };

export type RelatorioVendas = {
  corretores: CorretorOpcao[];
  resumo: {
    vendas_qtd: number;
    vendas_valor: number;
    ticket_medio: number;
    comissao_total: number;
    comissao_paga: number;
    comissao_a_pagar: number;
  };
  contratos: {
    id: string;
    numero: string | null;
    data: string | null;
    imovel: string;
    corretor: string;
    valor: number;
    comissao: number;
  }[];
};

export type LinhaPerformance = {
  corretor_id: string;
  corretor: string;
  ativo: boolean;
  leads: number;
  leads_ganhos: number;
  visitas_realizadas: number;
  vendas_qtd: number;
  vendas_valor: number;
  comissao: number;
};

export type RelatorioPerformance = {
  corretores: CorretorOpcao[];
  linhas: LinhaPerformance[];
};

export type LinhaMesLocacao = {
  mes: string;
  aluguel_recebido: number;
  inadimplencia: number;
  repasse_previsto: number;
  repassado: number;
  taxa_administracao: number;
};

export type RelatorioLocacao = {
  corretores: CorretorOpcao[];
  resumo: {
    aluguel_recebido: number;
    inadimplencia_valor: number;
    inadimplencia_qtd: number;
    inadimplencia_pct: number;
    repasse_previsto: number;
    repassado: number;
    a_repassar: number;
    taxa_administracao: number;
  };
  meses: LinhaMesLocacao[];
};

export type LinhaDre = {
  tipo: "receita" | "despesa";
  conta: string;
  valores: number[];
  total: number;
};

export type RelatorioDre = {
  meses: string[];
  receitas: LinhaDre[];
  despesas: LinhaDre[];
  totais: { receitas: number[]; despesas: number[]; resultado: number[] };
  total: { receitas: number; despesas: number; resultado: number };
};

/* ------------------------------------------------------------------ */
/* Helpers internos                                                    */
/* ------------------------------------------------------------------ */

type Sb = SupabaseClient<Database>;

const PAGINA = 1000;

/** Lê todas as linhas paginando (PostgREST limita a 1000 por requisição). */
async function todas<R>(
  consulta: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<R[]> {
  const out: R[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    const linhas = (data ?? []) as R[];
    out.push(...linhas);
    if (linhas.length < PAGINA) return out;
  }
}

async function resolverTenant(supabase: Sb, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.tenant_id) throw new Error("Usuário sem imobiliária vinculada");
  return data.tenant_id;
}

const inicioTs = (d: string) => `${d}T00:00:00-03:00`;
const fimTs = (d: string) => `${d}T23:59:59.999-03:00`;

/** Converte data/timestamp para o dia civil de São Paulo (YYYY-MM-DD). */
function diaBR(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (DATA_ISO.test(valor)) return valor;
  const ms = new Date(valor).getTime();
  if (Number.isNaN(ms)) return null;
  return new Date(ms - 3 * 3600_000).toISOString().slice(0, 10);
}

const noPeriodo = (dia: string | null, p: PeriodoInput) =>
  dia !== null && dia >= p.dataInicio && dia <= p.dataFim;

const r2 = (n: number) => Math.round(n * 100) / 100;

function mesesEntre(ini: string, fim: string): string[] {
  const [y0, m0] = ini.slice(0, 7).split("-").map(Number);
  const [y1, m1] = fim.slice(0, 7).split("-").map(Number);
  const out: string[] = [];
  let y = y0;
  let m = m0;
  while (y < y1 || (y === y1 && m <= m1)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

async function carregarCorretores(supabase: Sb, tenantId: string): Promise<CorretorOpcao[]> {
  const linhas = await todas<{ id: string; nome: string }>((de, ate) =>
    supabase
      .from("corretores")
      .select("id,nome")
      .eq("tenant_id", tenantId)
      .order("id")
      .range(de, ate),
  );
  return linhas
    .map((c) => ({ id: c.id, nome: c.nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

type ContratoVenda = {
  id: string;
  numero: string | null;
  valor: number;
  corretor_id: string | null;
  imovel_id: string | null;
  data_inicio: string | null;
  created_at: string;
};

/** Contratos de venda fechados (ativo/encerrado). Data do fechamento = início ou criação. */
async function carregarVendas(supabase: Sb, tenantId: string, p: PeriodoInput) {
  const contratos = await todas<ContratoVenda>((de, ate) =>
    supabase
      .from("contratos")
      .select("id,numero,valor,corretor_id,imovel_id,data_inicio,created_at")
      .eq("tenant_id", tenantId)
      .eq("tipo", "venda")
      .in("status", ["ativo", "encerrado"])
      .order("id")
      .range(de, ate),
  );
  return contratos.filter(
    (c) =>
      noPeriodo(diaBR(c.data_inicio) ?? diaBR(c.created_at), p) &&
      (!p.corretorId || c.corretor_id === p.corretorId),
  );
}

type ComissaoLinha = {
  id: string;
  valor: number;
  status: string;
  data_pagamento: string | null;
  data_prevista: string | null;
  created_at: string;
  corretor_id: string;
  contrato_id: string | null;
};

/** Comissões não canceladas, datadas por pagamento (ou previsão / criação). */
async function carregarComissoes(supabase: Sb, tenantId: string, p: PeriodoInput) {
  const linhas = await todas<ComissaoLinha>((de, ate) =>
    supabase
      .from("comissoes")
      .select("id,valor,status,data_pagamento,data_prevista,created_at,corretor_id,contrato_id")
      .eq("tenant_id", tenantId)
      .neq("status", "cancelada")
      .order("id")
      .range(de, ate),
  );
  return linhas.filter(
    (c) =>
      noPeriodo(diaBR(c.data_pagamento) ?? diaBR(c.data_prevista) ?? diaBR(c.created_at), p) &&
      (!p.corretorId || c.corretor_id === p.corretorId),
  );
}

/* ------------------------------------------------------------------ */
/* 1. Vendas e Comissões                                               */
/* ------------------------------------------------------------------ */

export const getRelatorioVendas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => periodoInput.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<RelatorioVendas> => {
    const { supabase, userId } = context;
    const tenantId = await resolverTenant(supabase, userId);

    const [vendas, comissoes, corretores, imoveis] = await Promise.all([
      carregarVendas(supabase, tenantId, data),
      carregarComissoes(supabase, tenantId, data),
      carregarCorretores(supabase, tenantId),
      todas<{ id: string; titulo: string | null }>((de, ate) =>
        supabase
          .from("imoveis")
          .select("id,titulo")
          .eq("tenant_id", tenantId)
          .order("id")
          .range(de, ate),
      ),
    ]);

    const nomeCorretor = new Map(corretores.map((c) => [c.id, c.nome]));
    const tituloImovel = new Map(imoveis.map((i) => [i.id, i.titulo ?? "Sem título"]));

    const comissaoPorContrato = new Map<string, number>();
    for (const c of comissoes) {
      if (!c.contrato_id) continue;
      comissaoPorContrato.set(
        c.contrato_id,
        (comissaoPorContrato.get(c.contrato_id) ?? 0) + Number(c.valor),
      );
    }

    const vendas_valor = vendas.reduce((s, v) => s + Number(v.valor ?? 0), 0);
    const comissao_paga = comissoes
      .filter((c) => c.status === "paga")
      .reduce((s, c) => s + Number(c.valor), 0);
    const comissao_a_pagar = comissoes
      .filter((c) => c.status !== "paga")
      .reduce((s, c) => s + Number(c.valor), 0);

    return {
      corretores,
      resumo: {
        vendas_qtd: vendas.length,
        vendas_valor: r2(vendas_valor),
        ticket_medio: vendas.length ? r2(vendas_valor / vendas.length) : 0,
        comissao_total: r2(comissao_paga + comissao_a_pagar),
        comissao_paga: r2(comissao_paga),
        comissao_a_pagar: r2(comissao_a_pagar),
      },
      contratos: vendas
        .map((v) => ({
          id: v.id,
          numero: v.numero,
          data: diaBR(v.data_inicio) ?? diaBR(v.created_at),
          imovel: v.imovel_id ? (tituloImovel.get(v.imovel_id) ?? "—") : "—",
          corretor: v.corretor_id ? (nomeCorretor.get(v.corretor_id) ?? "—") : "—",
          valor: r2(Number(v.valor ?? 0)),
          comissao: r2(comissaoPorContrato.get(v.id) ?? 0),
        }))
        .sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")),
    };
  });

/* ------------------------------------------------------------------ */
/* 2. Performance de Corretores                                        */
/* ------------------------------------------------------------------ */

export const getRelatorioPerformance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => periodoInput.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<RelatorioPerformance> => {
    const { supabase, userId } = context;
    const tenantId = await resolverTenant(supabase, userId);

    const [corretoresCompletos, leads, visitas, vendas, comissoes] = await Promise.all([
      todas<{ id: string; nome: string; ativo: boolean }>((de, ate) =>
        supabase
          .from("corretores")
          .select("id,nome,ativo")
          .eq("tenant_id", tenantId)
          .order("id")
          .range(de, ate),
      ),
      todas<{ corretor_id: string | null; status: string }>((de, ate) =>
        supabase
          .from("leads")
          .select("corretor_id,status")
          .eq("tenant_id", tenantId)
          .gte("created_at", inicioTs(data.dataInicio))
          .lte("created_at", fimTs(data.dataFim))
          .order("id")
          .range(de, ate),
      ),
      todas<{ corretor_id: string | null; status: string }>((de, ate) =>
        supabase
          .from("visitas")
          .select("corretor_id,status")
          .eq("tenant_id", tenantId)
          .gte("data_hora", inicioTs(data.dataInicio))
          .lte("data_hora", fimTs(data.dataFim))
          .order("id")
          .range(de, ate),
      ),
      carregarVendas(supabase, tenantId, data),
      carregarComissoes(supabase, tenantId, data),
    ]);

    const corretores = corretoresCompletos
      .map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo }))
      .filter((c) => !data.corretorId || c.id === data.corretorId);
    const visiveis = new Set(corretores.map((c) => c.id));

    const acum = new Map<
      string,
      {
        leads: number;
        ganhos: number;
        visitas: number;
        vendas_qtd: number;
        vendas_valor: number;
        comissao: number;
      }
    >();
    const bucket = (id: string) => {
      let b = acum.get(id);
      if (!b) {
        b = { leads: 0, ganhos: 0, visitas: 0, vendas_qtd: 0, vendas_valor: 0, comissao: 0 };
        acum.set(id, b);
      }
      return b;
    };

    for (const l of leads) {
      if (!l.corretor_id || !visiveis.has(l.corretor_id)) continue;
      const b = bucket(l.corretor_id);
      b.leads += 1;
      if (l.status === "ganho") b.ganhos += 1;
    }
    for (const v of visitas) {
      if (!v.corretor_id || !visiveis.has(v.corretor_id)) continue;
      if (v.status === "realizada") bucket(v.corretor_id).visitas += 1;
    }
    for (const v of vendas) {
      if (!v.corretor_id || !visiveis.has(v.corretor_id)) continue;
      const b = bucket(v.corretor_id);
      b.vendas_qtd += 1;
      b.vendas_valor += Number(v.valor ?? 0);
    }
    for (const c of comissoes) {
      if (!visiveis.has(c.corretor_id)) continue;
      bucket(c.corretor_id).comissao += Number(c.valor);
    }

    const linhas: LinhaPerformance[] = corretores
      .map((c) => {
        const b = acum.get(c.id);
        return {
          corretor_id: c.id,
          corretor: c.nome,
          ativo: c.ativo,
          leads: b?.leads ?? 0,
          leads_ganhos: b?.ganhos ?? 0,
          visitas_realizadas: b?.visitas ?? 0,
          vendas_qtd: b?.vendas_qtd ?? 0,
          vendas_valor: r2(b?.vendas_valor ?? 0),
          comissao: r2(b?.comissao ?? 0),
        };
      })
      .sort((a, b) => b.vendas_qtd - a.vendas_qtd || b.comissao - a.comissao || b.leads - a.leads);

    return {
      corretores: corretoresCompletos
        .map((c) => ({ id: c.id, nome: c.nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
      linhas,
    };
  });

/* ------------------------------------------------------------------ */
/* 3. Locação                                                          */
/* ------------------------------------------------------------------ */

export const getRelatorioLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => periodoInput.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<RelatorioLocacao> => {
    const { supabase, userId } = context;
    const tenantId = await resolverTenant(supabase, userId);

    const [contratos, corretores, parcelasBrutas, repasses] = await Promise.all([
      todas<{ id: string; corretor_id: string | null }>((de, ate) =>
        supabase
          .from("contratos")
          .select("id,corretor_id")
          .eq("tenant_id", tenantId)
          .eq("tipo", "locacao")
          .in("status", ["ativo", "encerrado"])
          .order("id")
          .range(de, ate),
      ),
      carregarCorretores(supabase, tenantId),
      todas<{
        contrato_id: string;
        valor: number;
        valor_base: number | null;
        status: string;
        data_vencimento: string;
        data_pagamento: string | null;
      }>((de, ate) =>
        supabase
          .from("contrato_parcelas")
          .select("contrato_id,valor,valor_base,status,data_vencimento,data_pagamento")
          .eq("tenant_id", tenantId)
          .neq("status", "cancelado")
          .order("id")
          .range(de, ate),
      ),
      todas<{
        contrato_id: string;
        mes_referencia: string;
        valor_repasse: number;
        taxa_admin_valor: number;
        status: string;
      }>((de, ate) =>
        supabase
          .from("locacao_repasses")
          .select("contrato_id,mes_referencia,valor_repasse,taxa_admin_valor,status")
          .eq("tenant_id", tenantId)
          .order("id")
          .range(de, ate),
      ),
    ]);

    // Relatório de Locação mostra o aluguel (valor_base). Encargos incluídos na cobrança
    // ficam fora destes totais. Parcela legada (valor_base nulo) usa o próprio valor.
    const parcelas = parcelasBrutas.map((p) => ({
      ...p,
      valor: Number(p.valor_base ?? p.valor),
    }));

    const contratosLocacao = new Map(
      contratos
        .filter((c) => !data.corretorId || c.corretor_id === data.corretorId)
        .map((c) => [c.id, true]),
    );
    const hoje = diaBR(new Date().toISOString()) ?? data.dataFim;
    const emLocacao = (contratoId: string) => contratosLocacao.has(contratoId);

    const parcelasLocacao = parcelas.filter((p) => emLocacao(p.contrato_id));
    const mesesPeriodo = new Set(mesesEntre(data.dataInicio, data.dataFim));
    const repassesPeriodo = repasses.filter(
      (r) => emLocacao(r.contrato_id) && mesesPeriodo.has(r.mes_referencia.slice(0, 7)),
    );

    // Inadimplência: vencida no período e não paga (atrasada, ou pendente com vencimento já passado).
    const inadimplente = (p: (typeof parcelasLocacao)[number]) => {
      const venc = diaBR(p.data_vencimento);
      if (!venc || !noPeriodo(venc, data)) return false;
      return p.status === "atrasado" || (p.status === "pendente" && venc < hoje);
    };
    const noPeriodoVenc = (p: (typeof parcelasLocacao)[number]) =>
      noPeriodo(diaBR(p.data_vencimento), data);

    const recebidas = parcelasLocacao.filter(
      (p) => p.status === "pago" && noPeriodo(diaBR(p.data_pagamento), data),
    );
    const aluguel_recebido = recebidas.reduce((s, p) => s + Number(p.valor), 0);
    const venc = parcelasLocacao.filter(noPeriodoVenc);
    const inad = venc.filter(inadimplente);
    const inadimplencia_valor = inad.reduce((s, p) => s + Number(p.valor), 0);
    const venc_valor = venc.reduce((s, p) => s + Number(p.valor), 0);

    const repasse_previsto = repassesPeriodo.reduce((s, r) => s + Number(r.valor_repasse), 0);
    const repassado = repassesPeriodo
      .filter((r) => r.status === "repassado")
      .reduce((s, r) => s + Number(r.valor_repasse), 0);
    const a_repassar = repassesPeriodo
      .filter((r) => r.status === "recebido")
      .reduce((s, r) => s + Number(r.valor_repasse), 0);
    const taxa_administracao = repassesPeriodo.reduce((s, r) => s + Number(r.taxa_admin_valor), 0);

    const meses: LinhaMesLocacao[] = mesesEntre(data.dataInicio, data.dataFim).map((mes) => {
      const doMes = (dia: string | null) => dia !== null && dia.slice(0, 7) === mes;
      return {
        mes,
        aluguel_recebido: r2(
          parcelasLocacao
            .filter((p) => p.status === "pago" && doMes(diaBR(p.data_pagamento)))
            .reduce((s, p) => s + Number(p.valor), 0),
        ),
        inadimplencia: r2(
          parcelasLocacao
            .filter((p) => {
              const v = diaBR(p.data_vencimento);
              return (
                !!v &&
                v.slice(0, 7) === mes &&
                (p.status === "atrasado" || (p.status === "pendente" && v < hoje))
              );
            })
            .reduce((s, p) => s + Number(p.valor), 0),
        ),
        repasse_previsto: r2(
          repassesPeriodo
            .filter((r) => r.mes_referencia.slice(0, 7) === mes)
            .reduce((s, r) => s + Number(r.valor_repasse), 0),
        ),
        repassado: r2(
          repassesPeriodo
            .filter((r) => r.mes_referencia.slice(0, 7) === mes && r.status === "repassado")
            .reduce((s, r) => s + Number(r.valor_repasse), 0),
        ),
        taxa_administracao: r2(
          repassesPeriodo
            .filter((r) => r.mes_referencia.slice(0, 7) === mes)
            .reduce((s, r) => s + Number(r.taxa_admin_valor), 0),
        ),
      };
    });

    return {
      corretores,
      resumo: {
        aluguel_recebido: r2(aluguel_recebido),
        inadimplencia_valor: r2(inadimplencia_valor),
        inadimplencia_qtd: inad.length,
        inadimplencia_pct: venc_valor > 0 ? r2((inadimplencia_valor / venc_valor) * 100) : 0,
        repasse_previsto: r2(repasse_previsto),
        repassado: r2(repassado),
        a_repassar: r2(a_repassar),
        taxa_administracao: r2(taxa_administracao),
      },
      meses,
    };
  });

/* ------------------------------------------------------------------ */
/* 4. DRE simplificada (regime de competência: data de vencimento)     */
/* ------------------------------------------------------------------ */

export const getRelatorioDre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => periodoInput.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<RelatorioDre> => {
    const { supabase, userId } = context;
    const tenantId = await resolverTenant(supabase, userId);

    const [lancamentos, planos] = await Promise.all([
      todas<{
        tipo: "receita" | "despesa";
        valor: number;
        data_vencimento: string;
        plano_conta_id: string | null;
      }>((de, ate) =>
        supabase
          .from("lancamentos_financeiros")
          .select("tipo,valor,data_vencimento,plano_conta_id")
          .eq("tenant_id", tenantId)
          .neq("status", "cancelado")
          .gte("data_vencimento", data.dataInicio)
          .lte("data_vencimento", data.dataFim)
          .order("id")
          .range(de, ate),
      ),
      todas<{ id: string; codigo: string; nome: string }>((de, ate) =>
        supabase
          .from("plano_contas")
          .select("id,codigo,nome")
          .eq("tenant_id", tenantId)
          .order("id")
          .range(de, ate),
      ),
    ]);

    const meses = mesesEntre(data.dataInicio, data.dataFim);
    const idx = new Map(meses.map((m, i) => [m, i]));
    const contaInfo = new Map(planos.map((p) => [p.id, `${p.codigo} — ${p.nome}`]));
    const NAO_CLASSIFICADO = "Não classificado";

    const linhas = new Map<string, LinhaDre>();
    for (const l of lancamentos) {
      const mesIdx = idx.get((l.data_vencimento ?? "").slice(0, 7));
      if (mesIdx === undefined) continue;
      const conta = (l.plano_conta_id && contaInfo.get(l.plano_conta_id)) || NAO_CLASSIFICADO;
      const chave = `${l.tipo}|${conta}`;
      let linha = linhas.get(chave);
      if (!linha) {
        linha = {
          tipo: l.tipo,
          conta,
          valores: meses.map(() => 0),
          total: 0,
        };
        linhas.set(chave, linha);
      }
      linha.valores[mesIdx] += Number(l.valor);
      linha.total += Number(l.valor);
    }

    const finalizar = (tipo: "receita" | "despesa") =>
      Array.from(linhas.values())
        .filter((l) => l.tipo === tipo)
        .map((l) => ({
          ...l,
          valores: l.valores.map(r2),
          total: r2(l.total),
        }))
        .sort((a, b) => a.conta.localeCompare(b.conta));

    const receitas = finalizar("receita");
    const despesas = finalizar("despesa");
    const somaMes = (ls: LinhaDre[]) =>
      meses.map((_, i) => r2(ls.reduce((s, l) => s + l.valores[i], 0)));
    const totR = somaMes(receitas);
    const totD = somaMes(despesas);
    const somaTotal = (ls: LinhaDre[]) => r2(ls.reduce((s, l) => s + l.total, 0));
    const tR = somaTotal(receitas);
    const tD = somaTotal(despesas);

    return {
      meses,
      receitas,
      despesas,
      totais: {
        receitas: totR,
        despesas: totD,
        resultado: meses.map((_, i) => r2(totR[i] - totD[i])),
      },
      total: { receitas: tR, despesas: tD, resultado: r2(tR - tD) },
    };
  });
