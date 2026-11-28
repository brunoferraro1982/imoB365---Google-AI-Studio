import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Json } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getClienteEvolutionDoTenant,
  type ClienteEvolutionTenant,
  type EvolutionCanalConfig,
} from "@/integrations/evolution/client.server";
import {
  dataISO,
  hojeISO,
  normalizarTelefoneBR,
  renderizarMensagem,
  reguaCobrancaSchema,
  reguaDeConfig,
  reguaParaConfig,
  somarDiasISO,
  type ReguaCobranca,
} from "@/lib/reguaCobranca";

// Régua de cobrança por WhatsApp (locação). Usa a mesma linha de
// tenant_atendimento_canal_config (canal = 'whatsapp') da Evolution API e
// grava as regras em config.regua_cobranca, preservando as demais chaves.
//
// Idempotência: cada parcela recebe `ultimo_aviso_em` ao ser enviada. O cron
// não reenvia para uma parcela já avisada no dia (fuso de São Paulo). Depende
// da coluna `contrato_parcelas.ultimo_aviso_em` (migração ainda não aplicada);
// sem ela, o update falha, o erro é logado e a régua continua funcionando, mas
// sem proteção contra reexecução no mesmo dia.
//
// Campos de boleto (`boleto_url`) também dependem da migração planejada; são
// lidos com cast e, se ausentes, a mensagem sai sem link.

/** Teto de envios por execução do cron (proteção contra disparo em massa). */
export const LIMITE_ENVIOS_POR_EXECUCAO = 200;

type ParcelaCobranca = {
  id: string;
  tenant_id: string;
  contrato_id: string;
  numero: number;
  tipo: string;
  valor: number;
  data_vencimento: string;
  status: string;
  boleto_url?: string | null;
  ultimo_aviso_em?: string | null;
  contratos: { status: string; tipo: string; imovel_id: string | null } | null;
};

type TipoAviso = "antes" | "no_dia" | "atraso";

type ResultadoEnvio = "enviado" | "sem_contato" | "erro";

// ---------------------------------------------------------------------------
// Autorização e carga de configuração
// ---------------------------------------------------------------------------

async function resolveTenantId(supabase: SupabaseClient<Database>, userId: string) {
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.tenant_id) throw new Error("Usuário sem imobiliária vinculada");
  return profile.tenant_id as string;
}

async function temPapel(
  supabase: SupabaseClient<Database>,
  userId: string,
  tenantId: string,
  papeis: Array<"admin" | "financeiro">,
): Promise<boolean> {
  const checks = await Promise.all([
    ...papeis.map((role) =>
      supabase.rpc("has_role_in_tenant", { _user_id: userId, _tenant_id: tenantId, _role: role }),
    ),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  return checks.some((r) => !!r.data);
}

async function requireTenantAdmin(
  supabase: SupabaseClient<Database>,
  userId: string,
  tenantId: string,
) {
  if (!(await temPapel(supabase, userId, tenantId, ["admin"]))) {
    throw new Error("Apenas administradores podem configurar a régua de cobrança");
  }
}

async function carregarLinhaCanal(tenantId: string) {
  const { data } = await (supabaseAdmin as any)
    .from("tenant_atendimento_canal_config")
    .select("config,ativo")
    .eq("tenant_id", tenantId)
    .eq("canal", "whatsapp")
    .maybeSingle();
  return {
    existe: !!data,
    ativo: !!data?.ativo,
    config: (data?.config ?? {}) as EvolutionCanalConfig & { regua_cobranca?: unknown },
  };
}

export type ReguaCobrancaStatus = {
  canalConfigurado: boolean;
  canalAtivo: boolean;
  regua: ReguaCobranca;
};

export const obterReguaCobranca = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ReguaCobrancaStatus> => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenantId(supabase, userId);
    await requireTenantAdmin(supabase, userId, tenantId);

    const canal = await carregarLinhaCanal(tenantId);
    return {
      canalConfigurado: canal.existe && !!(canal.config.instance_url && canal.config.api_key),
      canalAtivo: canal.ativo,
      regua: reguaDeConfig(canal.config.regua_cobranca as never),
    };
  });

export const salvarReguaCobranca = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => reguaCobrancaSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenantId(supabase, userId);
    await requireTenantAdmin(supabase, userId, tenantId);

    const canal = await carregarLinhaCanal(tenantId);
    if (!canal.existe) {
      throw new Error("Configure a conexão da Evolution API antes de ativar a régua de cobrança");
    }

    // Mescla: só a chave regua_cobranca muda; instância, chave e demais usos seguem intactos.
    const config = {
      ...canal.config,
      regua_cobranca: reguaParaConfig(data as ReguaCobranca),
    };
    const { error } = await (supabaseAdmin as any)
      .from("tenant_atendimento_canal_config")
      .update({ config: config as unknown as Json })
      .eq("tenant_id", tenantId)
      .eq("canal", "whatsapp");
    if (error) throw new Error("Não foi possível salvar a régua de cobrança");

    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Envio de uma cobrança
// ---------------------------------------------------------------------------

async function carregarContatoEImovel(parcela: ParcelaCobranca) {
  const papel = parcela.contratos?.tipo === "locacao" ? "locatario" : "comprador";
  const { data: parte } = await (supabaseAdmin as any)
    .from("contrato_partes")
    .select("nome,telefone")
    .eq("contrato_id", parcela.contrato_id)
    .eq("papel", papel)
    .maybeSingle();

  let imovel = "o imóvel";
  const imovelId = parcela.contratos?.imovel_id;
  if (imovelId) {
    const { data: im } = await (supabaseAdmin as any)
      .from("imoveis")
      .select("titulo")
      .eq("id", imovelId)
      .eq("tenant_id", parcela.tenant_id)
      .maybeSingle();
    if (im?.titulo) imovel = im.titulo as string;
  }

  return {
    locatario: (parte?.nome as string | undefined) ?? "cliente",
    telefone: (parte?.telefone as string | null | undefined) ?? null,
    imovel,
  };
}

/**
 * Monta e envia uma mensagem de cobrança para uma parcela. Nunca lança: devolve
 * o resultado para o chamador decidir o que reportar.
 */
async function enviarCobrancaParcela(opts: {
  cliente: ClienteEvolutionTenant;
  parcela: ParcelaCobranca;
  modelo: string;
}): Promise<ResultadoEnvio> {
  const { cliente, parcela, modelo } = opts;
  const contato = await carregarContatoEImovel(parcela);
  const numero = normalizarTelefoneBR(contato.telefone);
  if (!numero) return "sem_contato";

  const texto = renderizarMensagem(modelo, {
    locatario: contato.locatario,
    valor: Number(parcela.valor),
    vencimento: parcela.data_vencimento,
    imovel: contato.imovel,
    linkBoleto: parcela.boleto_url ?? null,
  });

  const envio = await cliente.enviarTexto(numero, texto);
  if (!envio.ok) {
    console.error("[regua-cobranca] envio falhou", { parcela: parcela.id, motivo: envio.motivo });
    return "erro";
  }

  // Marca como avisada (idempotência do cron). Falha aqui não desfaz o envio.
  const { error } = await (supabaseAdmin as any)
    .from("contrato_parcelas")
    .update({ ultimo_aviso_em: new Date().toISOString() })
    .eq("id", parcela.id)
    .eq("tenant_id", parcela.tenant_id);
  if (error) {
    console.error("[regua-cobranca] falha ao registrar aviso", { parcela: parcela.id });
  }
  return "enviado";
}

function modeloPara(regua: ReguaCobranca, tipo: TipoAviso): string {
  if (tipo === "antes") return regua.modeloAntes;
  if (tipo === "no_dia") return regua.modeloNoDia;
  return regua.modeloAtraso;
}

// ---------------------------------------------------------------------------
// Cron: régua automática (chamado por api.public.cron.regua-cobranca.ts)
// ---------------------------------------------------------------------------

export type ResumoReguaCobranca = {
  tenantsAtivos: number;
  enviados: number;
  ignorados: number;
  semContato: number;
  erros: number;
  limite: number;
  limiteAtingido: boolean;
};

export async function executarReguaCobranca(
  opts: { agora?: Date; limite?: number } = {},
): Promise<ResumoReguaCobranca> {
  const limite = opts.limite ?? LIMITE_ENVIOS_POR_EXECUCAO;
  const hoje = hojeISO(opts.agora);

  const { data: canais, error } = await (supabaseAdmin as any)
    .from("tenant_atendimento_canal_config")
    .select("tenant_id,config")
    .eq("canal", "whatsapp")
    .eq("ativo", true);
  if (error) throw new Error("Falha ao carregar canais de WhatsApp");

  const resumo: ResumoReguaCobranca = {
    tenantsAtivos: 0,
    enviados: 0,
    ignorados: 0,
    semContato: 0,
    erros: 0,
    limite,
    limiteAtingido: false,
  };

  for (const canal of (canais ?? []) as Array<{
    tenant_id: string;
    config: { regua_cobranca?: unknown } | null;
  }>) {
    if (resumo.limiteAtingido) break;
    const reguaCfg = canal.config?.regua_cobranca as { ativo?: boolean } | undefined;
    if (!reguaCfg?.ativo) continue;

    const cliente = await getClienteEvolutionDoTenant(canal.tenant_id);
    if (!cliente) continue;
    resumo.tenantsAtivos++;

    const regua = reguaDeConfig(reguaCfg as never);
    const alvos: Array<{ tipo: TipoAviso; data: string }> = [];
    if (regua.diasAntes) alvos.push({ tipo: "antes", data: somarDiasISO(hoje, regua.diasAntes) });
    if (regua.noDia) alvos.push({ tipo: "no_dia", data: hoje });
    for (const dias of regua.diasAtraso) {
      alvos.push({ tipo: "atraso", data: somarDiasISO(hoje, -dias) });
    }

    for (const alvo of alvos) {
      const restante = limite - resumo.enviados;
      if (restante <= 0) {
        resumo.limiteAtingido = true;
        break;
      }

      const { data: parcelas, error: erroBusca } = await (supabaseAdmin as any)
        .from("contrato_parcelas")
        .select("*, contratos!inner(status,tipo,imovel_id)")
        .eq("tenant_id", canal.tenant_id)
        .eq("data_vencimento", alvo.data)
        .in("status", ["pendente", "atrasado"])
        .eq("contratos.status", "ativo")
        .eq("contratos.tipo", "locacao")
        .limit(restante);
      if (erroBusca) {
        console.error("[regua-cobranca] falha ao buscar parcelas", { tenant: canal.tenant_id });
        resumo.erros++;
        continue;
      }

      for (const parcela of (parcelas ?? []) as ParcelaCobranca[]) {
        if (resumo.enviados >= limite) {
          resumo.limiteAtingido = true;
          break;
        }
        // Já avisada hoje (reexecução do cron no mesmo dia): não repete.
        if (parcela.ultimo_aviso_em && dataISO(new Date(parcela.ultimo_aviso_em)) === hoje) {
          resumo.ignorados++;
          continue;
        }

        const resultado = await enviarCobrancaParcela({
          cliente,
          parcela,
          modelo: modeloPara(regua, alvo.tipo),
        });
        if (resultado === "enviado") resumo.enviados++;
        else if (resultado === "sem_contato") resumo.semContato++;
        else resumo.erros++;
      }
    }
  }

  return resumo;
}

// ---------------------------------------------------------------------------
// Botão "Enviar cobrança agora" (uma parcela, sob demanda)
// ---------------------------------------------------------------------------

const enviarAgoraSchema = z.object({ parcelaId: z.string().uuid("Parcela inválida") });

export const enviarCobrancaParcelaAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => enviarAgoraSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenantId(supabase, userId);
    if (!(await temPapel(supabase, userId, tenantId, ["admin", "financeiro"]))) {
      throw new Error("Apenas administradores e financeiro podem enviar cobranças");
    }

    const canal = await carregarLinhaCanal(tenantId);
    const cliente = await getClienteEvolutionDoTenant(tenantId);
    if (!cliente || !canal.ativo) {
      throw new Error(
        "Ative o WhatsApp (Evolution API) em Configurações antes de enviar cobranças",
      );
    }

    const { data: parcela } = await (supabaseAdmin as any)
      .from("contrato_parcelas")
      .select("*, contratos!inner(status,tipo,imovel_id)")
      .eq("id", data.parcelaId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (!parcela) throw new Error("Parcela não encontrada");
    if (!["pendente", "atrasado"].includes(parcela.status)) {
      throw new Error("A parcela não está em aberto");
    }

    // Escolhe o modelo pela posição do vencimento em relação a hoje.
    const hoje = hojeISO();
    const tipo: TipoAviso =
      parcela.data_vencimento < hoje
        ? "atraso"
        : parcela.data_vencimento === hoje
          ? "no_dia"
          : "antes";
    const regua = reguaDeConfig(canal.config.regua_cobranca as never);

    const resultado = await enviarCobrancaParcela({
      cliente,
      parcela: parcela as ParcelaCobranca,
      modelo: modeloPara(regua, tipo),
    });
    if (resultado === "sem_contato") {
      throw new Error("Cadastre o telefone do locatário nas partes do contrato antes de cobrar");
    }
    if (resultado === "erro") {
      throw new Error("Não foi possível enviar a mensagem agora. Tente novamente em instantes.");
    }
    return { ok: true };
  });
