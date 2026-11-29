import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { addDias } from "@/lib/locacaoDatas";
import { calcularAlertasLocacao, hojeSaoPaulo } from "@/lib/alertasLocacao.functions";
import { formatBRL } from "@/lib/format";

// Briefing do dia da tela inicial (/app). Somente leitura e determinístico (sem IA).
//
// Regras (datas em America/Sao_Paulo):
//   - locação (só admin/financeiro/super_admin, mesma permissão de alertasLocacao):
//     parcelas vencendo hoje, parcelas atrasadas, reajustes atrasados, garantias vencidas;
//   - visitas agendadas/confirmadas para hoje;
//   - tarefas pendentes vencidas ou com prazo hoje (prazo < amanhã); sem prazo, não entram;
//   - leads criados nas últimas 24h.
//
// Escopo de dados:
//   - admin/financeiro/super_admin: tenant inteiro;
//   - demais (corretor): só o que é dele (visitas por corretor_id, tarefas por
//     responsavel_user_id, leads por corretor_id). Sem corretores.id vinculado, as
//     seções de visitas/leads ficam zeradas.
//
// SEGURANÇA: tenant_id derivado do perfil do usuário autenticado (nunca do cliente);
// a RLS continua valendo e os filtros de escopo são explícitos.

const LIMITE_ITENS = 5;

export type BriefingLinha = { texto: string; to: string; search?: Record<string, string> };

export type BriefingSecao = {
  id: "locacao" | "visitas" | "tarefas" | "leads";
  titulo: string;
  total: number;
  linhas: BriefingLinha[];
};

export type BriefingDoDia = {
  hoje: string;
  total: number;
  secoes: BriefingSecao[];
};

type Supa = SupabaseClient<Database>;

function plural(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export const obterBriefingDoDia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BriefingDoDia> => {
    const { supabase, userId } = context;

    const { data: profile } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    if (!profile?.tenant_id) throw new Error("Usuário sem imobiliária vinculada");
    const tenantId = profile.tenant_id as string;

    const [{ data: isAdmin }, { data: isFinanceiro }, { data: isSuper }, { data: corretor }] =
      await Promise.all([
        supabase.rpc("has_role_in_tenant", {
          _user_id: userId,
          _tenant_id: tenantId,
          _role: "admin",
        }),
        supabase.rpc("has_role_in_tenant", {
          _user_id: userId,
          _tenant_id: tenantId,
          _role: "financeiro",
        }),
        supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
        supabase
          .from("corretores")
          .select("id")
          .eq("tenant_id", tenantId)
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

    const veTenant = Boolean(isAdmin || isFinanceiro || isSuper);
    const corretorId = (corretor?.id as string | undefined) ?? null;

    const hoje = hojeSaoPaulo();
    const inicioHoje = `${hoje}T00:00:00-03:00`;
    const inicioAmanha = `${addDias(hoje, 1)}T00:00:00-03:00`;
    const ultimas24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [locacao, visitas, tarefas, leads] = await Promise.all([
      veTenant ? secaoLocacao(supabase, tenantId) : Promise.resolve(null),
      secaoVisitas(supabase, tenantId, { veTenant, corretorId, inicioHoje, inicioAmanha }),
      secaoTarefas(supabase, tenantId, { veTenant, userId, inicioHoje, inicioAmanha }),
      secaoLeads(supabase, tenantId, { veTenant, corretorId, ultimas24h }),
    ]);

    const secoes = [locacao, visitas, tarefas, leads].filter((s): s is BriefingSecao => s !== null);

    return {
      hoje,
      total: secoes.reduce((acc, s) => acc + s.total, 0),
      secoes,
    };
  });

async function secaoLocacao(supabase: Supa, tenantId: string): Promise<BriefingSecao> {
  const alertas = await calcularAlertasLocacao(supabase, tenantId);
  const linhas: BriefingLinha[] = [];
  let total = 0;

  const { venceHoje, atrasadas } = alertas.recebimentos;
  if (venceHoje.quantidade > 0) {
    total += venceHoje.quantidade;
    linhas.push({
      texto: `${plural(venceHoje.quantidade, "parcela vence hoje", "parcelas vencem hoje")} · ${formatBRL(venceHoje.valor)}`,
      to: "/app/locacao",
    });
  }
  if (atrasadas.quantidade > 0) {
    total += atrasadas.quantidade;
    linhas.push({
      texto: `${plural(atrasadas.quantidade, "parcela atrasada", "parcelas atrasadas")} · ${formatBRL(atrasadas.valor)}`,
      to: "/app/locacao",
      search: { filtro: "atrasadas" },
    });
  }
  if (alertas.reajustes.atrasados > 0) {
    total += alertas.reajustes.atrasados;
    linhas.push({
      texto: plural(alertas.reajustes.atrasados, "reajuste atrasado", "reajustes atrasados"),
      to: "/app/locacao",
      search: { filtro: "reajusteAtrasado" },
    });
  }
  if (alertas.garantias.vencidas > 0) {
    total += alertas.garantias.vencidas;
    linhas.push({
      texto: plural(alertas.garantias.vencidas, "garantia vencida", "garantias vencidas"),
      to: "/app/locacao",
    });
  }

  return { id: "locacao", titulo: "Locação", total, linhas };
}

async function secaoVisitas(
  supabase: Supa,
  tenantId: string,
  opts: { veTenant: boolean; corretorId: string | null; inicioHoje: string; inicioAmanha: string },
): Promise<BriefingSecao> {
  const titulo = "Visitas de hoje";
  if (!opts.veTenant && !opts.corretorId) {
    return { id: "visitas", titulo, total: 0, linhas: [] };
  }

  let q = supabase
    .from("visitas")
    .select("id,data_hora,imovel:imoveis(titulo),lead:leads(nome)", { count: "exact" })
    .eq("tenant_id", tenantId)
    .in("status", ["agendada", "confirmada"])
    .gte("data_hora", opts.inicioHoje)
    .lt("data_hora", opts.inicioAmanha)
    .order("data_hora", { ascending: true })
    .limit(LIMITE_ITENS);
  if (!opts.veTenant && opts.corretorId) q = q.eq("corretor_id", opts.corretorId);

  const { data, count, error } = await q;
  if (error) throw new Error(`Falha ao carregar visitas: ${error.message}`);

  const linhas = (data ?? []).map((v) => {
    const hora = new Date(v.data_hora).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Sao_Paulo",
    });
    const imovel = (v.imovel as { titulo?: string } | null)?.titulo ?? "Imóvel";
    const lead = (v.lead as { nome?: string } | null)?.nome;
    return {
      texto: `${hora} · ${imovel}${lead ? ` · ${lead}` : ""}`,
      to: "/app/visitas",
    };
  });

  return { id: "visitas", titulo, total: count ?? 0, linhas };
}

async function secaoTarefas(
  supabase: Supa,
  tenantId: string,
  opts: { veTenant: boolean; userId: string; inicioHoje: string; inicioAmanha: string },
): Promise<BriefingSecao> {
  const titulo = "Tarefas vencidas ou de hoje";
  let q = supabase
    .from("lead_tarefas")
    .select("id,titulo,prazo", { count: "exact" })
    .eq("tenant_id", tenantId)
    .eq("status", "pendente")
    .lt("prazo", opts.inicioAmanha)
    .order("prazo", { ascending: true })
    .limit(LIMITE_ITENS);
  if (!opts.veTenant) q = q.eq("responsavel_user_id", opts.userId);

  const { data, count, error } = await q;
  if (error) throw new Error(`Falha ao carregar tarefas: ${error.message}`);

  const linhas = (data ?? []).map((t) => {
    const vencida = (t.prazo as string) < opts.inicioHoje;
    return {
      texto: `${t.titulo}${vencida ? " · vencida" : " · vence hoje"}`,
      to: "/app/tarefas",
    };
  });

  return { id: "tarefas", titulo, total: count ?? 0, linhas };
}

async function secaoLeads(
  supabase: Supa,
  tenantId: string,
  opts: { veTenant: boolean; corretorId: string | null; ultimas24h: string },
): Promise<BriefingSecao> {
  const titulo = "Leads novos (24h)";
  if (!opts.veTenant && !opts.corretorId) {
    return { id: "leads", titulo, total: 0, linhas: [] };
  }

  let q = supabase
    .from("leads")
    .select("id,nome", { count: "exact" })
    .eq("tenant_id", tenantId)
    .gte("created_at", opts.ultimas24h)
    .order("created_at", { ascending: false })
    .limit(LIMITE_ITENS);
  if (!opts.veTenant && opts.corretorId) q = q.eq("corretor_id", opts.corretorId);

  const { data, count, error } = await q;
  if (error) throw new Error(`Falha ao carregar leads: ${error.message}`);

  const linhas = (data ?? []).map((l) => ({ texto: l.nome, to: "/app/leads" }));

  return { id: "leads", titulo, total: count ?? 0, linhas };
}
