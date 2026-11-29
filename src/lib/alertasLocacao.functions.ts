import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { addDias, addMeses, proximoAniversario } from "@/lib/locacaoDatas";

// Painel de alertas da locação. Somente leitura: não há migração nesta etapa.
//
// Regras (todas em relação a "hoje", no fuso de São Paulo):
//   - recebimentos atrasados: contrato_parcelas em aberto (pendente/atrasado) com vencimento < hoje;
//   - a receber no mês: parcelas em aberto com vencimento entre hoje e o fim do mês corrente;
//   - repasses pendentes: locacao_repasses com status diferente de 'repassado';
//     atrasados = pendentes cujo mes_referencia é anterior ao mês corrente;
//   - reajustes atrasados: locacao_reajustes.proximo_reajuste < hoje (contratos ativos);
//     em 60 dias: proximo_reajuste em [hoje, hoje+60]; sem linha em locacao_reajustes, usa o
//     próximo aniversário de contratos.data_inicio (somente para o "em 60 dias");
//   - renovações: contratos ativos com data_fim < hoje (vencidas) ou em [hoje, hoje+60];
//   - garantias: locacao_garantias ativas, agrupadas por tipo, com contagem de vencidas.
//
// SEGURANÇA:
//   - tenant_id sempre derivado do perfil do usuário autenticado (nunca do cliente);
//   - permissão igual à da cobrança de locação: admin, financeiro ou super_admin;
//   - as consultas passam pela RLS; o filtro por tenant é explícito também.

export const FILTROS_ALERTA = [
  "atrasadas",
  "aReceberMes",
  "reajusteAtrasado",
  "reajuste60",
  "renovacaoVencida",
  "venc60",
] as const;

export type FiltroAlerta = (typeof FILTROS_ALERTA)[number];

export type AlertasLocacao = {
  hoje: string;
  recebimentos: {
    atrasadas: { quantidade: number; valor: number; contratos: number };
    aReceberMes: { quantidade: number; valor: number };
    /** Parcelas em aberto com vencimento exatamente hoje (usado pelo briefing do dia). */
    venceHoje: { quantidade: number; valor: number };
  };
  repasses: { pendentes: number; atrasados: number };
  reajustes: { atrasados: number; em60: number };
  renovacoes: { vencidas: number; em60: number };
  garantias: { ativas: number; vencidas: number; porTipo: Record<string, number> };
  /** Ids de contratos de locação para cada filtro da listagem (mesma definição dos cards). */
  contratosPorFiltro: Record<FiltroAlerta, string[]>;
};

const PAGINA = 1000;

export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

type Resultado<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Lê todas as linhas de uma consulta paginada por range (limite de 1000 por requisição). */
async function lerTodas<T>(consulta: (de: number, ate: number) => Resultado<T>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error(`Falha ao carregar alertas: ${error.message}`);
    const lote = data ?? [];
    linhas.push(...lote);
    if (lote.length < PAGINA) return linhas;
  }
}

// Mesma regra de permissão de src/lib/cobranca-locacao.functions.ts.
async function resolverTenant(supabase: SupabaseClient<Database>, userId: string): Promise<string> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.tenant_id) throw new Error("Usuário sem imobiliária vinculada");
  const tenantId = profile.tenant_id as string;

  const [{ data: isAdmin }, { data: isFinanceiro }, { data: isSuper }] = await Promise.all([
    supabase.rpc("has_role_in_tenant", { _user_id: userId, _tenant_id: tenantId, _role: "admin" }),
    supabase.rpc("has_role_in_tenant", {
      _user_id: userId,
      _tenant_id: tenantId,
      _role: "financeiro",
    }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (!isAdmin && !isFinanceiro && !isSuper) {
    throw new Error("Sem permissão para ver os alertas de locação");
  }
  return tenantId;
}

export const obterAlertasLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AlertasLocacao> => {
    const { supabase, userId } = context;
    const tenantId = await resolverTenant(supabase, userId);
    return calcularAlertasLocacao(supabase, tenantId);
  });

/**
 * Calcula os alertas de locação de um tenant já autorizado.
 * Não checa permissão: quem chama deve ter validado antes (ver obterAlertasLocacao).
 */
export async function calcularAlertasLocacao(
  supabase: SupabaseClient<Database>,
  tenantId: string,
): Promise<AlertasLocacao> {
  const hoje = hojeSaoPaulo();
  const limite60 = addDias(hoje, 60);
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  const fimMes = addDias(addMeses(inicioMes, 1), -1);
  const mesAnterior = inicioMes;

  const contratos = await lerTodas((de, ate) =>
    supabase
      .from("contratos")
      .select("id,status,data_inicio,data_fim")
      .eq("tenant_id", tenantId)
      .eq("tipo", "locacao")
      .order("id")
      .range(de, ate),
  );
  const contratoPorId = new Map(contratos.map((c) => [c.id, c]));

  // Parcelas em aberto de contratos de locação (filtro por contrato feito em memória).
  const parcelas = (
    await lerTodas((de, ate) =>
      supabase
        .from("contrato_parcelas")
        .select("id,contrato_id,valor,data_vencimento,status")
        .eq("tenant_id", tenantId)
        .in("status", ["pendente", "atrasado"])
        .order("id")
        .range(de, ate),
    )
  ).filter((p) => contratoPorId.has(p.contrato_id));

  const parcelasAtrasadas = parcelas.filter((p) => p.data_vencimento < hoje);
  const parcelasNoMes = parcelas.filter(
    (p) => p.data_vencimento >= hoje && p.data_vencimento <= fimMes,
  );
  const parcelasHoje = parcelas.filter((p) => p.data_vencimento === hoje);
  const somaValor = (lista: { valor: number }[]) =>
    Math.round(lista.reduce((acc, p) => acc + Number(p.valor || 0), 0) * 100) / 100;

  const repasses = await lerTodas((de, ate) =>
    supabase
      .from("locacao_repasses")
      .select("id,status,mes_referencia")
      .eq("tenant_id", tenantId)
      .neq("status", "repassado")
      .order("id")
      .range(de, ate),
  );

  const reajustes = await lerTodas((de, ate) =>
    supabase
      .from("locacao_reajustes")
      .select("id,contrato_id,proximo_reajuste")
      .eq("tenant_id", tenantId)
      .order("id")
      .range(de, ate),
  );
  const reajustePorContrato = new Map(reajustes.map((r) => [r.contrato_id, r]));

  const garantias = await lerTodas((de, ate) =>
    supabase
      .from("locacao_garantias")
      .select("id,tipo,vencimento")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("id")
      .range(de, ate),
  );

  const ids = {
    atrasadas: new Set<string>(),
    aReceberMes: new Set<string>(),
    reajusteAtrasado: new Set<string>(),
    reajuste60: new Set<string>(),
    renovacaoVencida: new Set<string>(),
    venc60: new Set<string>(),
  };

  for (const p of parcelasAtrasadas) ids.atrasadas.add(p.contrato_id);
  for (const p of parcelasNoMes) ids.aReceberMes.add(p.contrato_id);

  let reajustesAtrasados = 0;
  let reajustes60 = 0;
  let renovacoesVencidas = 0;
  let renovacoes60 = 0;

  for (const c of contratos) {
    if (c.status !== "ativo") continue;

    // Reajuste: linha de locacao_reajustes; sem ela, aniversário do contrato (só para "em 60 dias").
    const linha = reajustePorContrato.get(c.id);
    if (linha?.proximo_reajuste) {
      if (linha.proximo_reajuste < hoje) {
        reajustesAtrasados++;
        ids.reajusteAtrasado.add(c.id);
      } else if (linha.proximo_reajuste <= limite60) {
        reajustes60++;
        ids.reajuste60.add(c.id);
      }
    } else {
      const aniversario = proximoAniversario(c.data_inicio, hoje);
      if (aniversario && aniversario <= limite60) {
        reajustes60++;
        ids.reajuste60.add(c.id);
      }
    }

    // Renovação: data_fim do contrato ativo.
    if (c.data_fim) {
      if (c.data_fim < hoje) {
        renovacoesVencidas++;
        ids.renovacaoVencida.add(c.id);
      } else if (c.data_fim <= limite60) {
        renovacoes60++;
        ids.venc60.add(c.id);
      }
    }
  }

  const porTipo: Record<string, number> = {};
  let garantiasVencidas = 0;
  for (const g of garantias) {
    porTipo[g.tipo] = (porTipo[g.tipo] ?? 0) + 1;
    if (g.vencimento && g.vencimento < hoje) garantiasVencidas++;
  }

  const repassesAtrasados = repasses.filter((r) => r.mes_referencia < mesAnterior).length;

  return {
    hoje,
    recebimentos: {
      atrasadas: {
        quantidade: parcelasAtrasadas.length,
        valor: somaValor(parcelasAtrasadas),
        contratos: ids.atrasadas.size,
      },
      aReceberMes: { quantidade: parcelasNoMes.length, valor: somaValor(parcelasNoMes) },
      venceHoje: { quantidade: parcelasHoje.length, valor: somaValor(parcelasHoje) },
    },
    repasses: { pendentes: repasses.length, atrasados: repassesAtrasados },
    reajustes: { atrasados: reajustesAtrasados, em60: reajustes60 },
    renovacoes: { vencidas: renovacoesVencidas, em60: renovacoes60 },
    garantias: { ativas: garantias.length, vencidas: garantiasVencidas, porTipo },
    contratosPorFiltro: {
      atrasadas: [...ids.atrasadas],
      aReceberMes: [...ids.aReceberMes],
      reajusteAtrasado: [...ids.reajusteAtrasado],
      reajuste60: [...ids.reajuste60],
      renovacaoVencida: [...ids.renovacaoVencida],
      venc60: [...ids.venc60],
    },
  };
}
