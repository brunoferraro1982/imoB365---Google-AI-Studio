import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isValidCPF } from "@/lib/format";
import {
  criarAdaptadorCredito,
  PROVEDORES_CREDITO,
  PROVEDOR_CREDITO_NOME,
  type ProvedorCredito,
  type ResultadoCredito,
  type TesteConexaoCredito,
} from "@/integrations/credito/index.server";
import {
  cifrarSegredoCredito,
  decifrarSegredoCredito,
  type ChaveCifrada,
} from "@/integrations/credito/cifra.server";

// Consulta de crédito POR TENANT (BYO provedor).
//
// Configuração em tenant_integracoes_financeiras com tipo = 'consulta_credito':
//   - provider = id do provedor (simulacao | asaas_serasa | locacheck | outro)
//   - config   = { ambiente, api_key_enc (cifrada), api_key_last4 }
//
// SEGURANÇA:
//   - A chave nunca volta ao navegador: só a máscara "••••1234".
//   - tenant_id é sempre derivado do perfil do usuário autenticado.
//   - O log de consulta guarda o CPF MASCARADO, nunca o CPF em claro.
//   - Consulta exige consentimento explícito do titular (LGPD).

const PROVIDER_CONFIG = "credito";
const TIPO = "consulta_credito";

type CreditoConfigJson = {
  ambiente?: "sandbox" | "producao";
  api_key_enc?: ChaveCifrada | null;
  api_key_last4?: string | null;
};

type LinhaCredito = {
  id: string;
  nome_exibicao: string;
  provider: string;
  config: CreditoConfigJson;
  ativo: boolean;
};

// ─── Tenant e permissões ──────────────────────────────────────────────────

async function resolveTenantId(supabase: any, userId: string): Promise<string> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.tenant_id) throw new Error("Usuário sem imobiliária vinculada");
  return profile.tenant_id as string;
}

async function temPapel(supabase: any, userId: string, tenantId: string, role: string) {
  const { data } = await supabase.rpc("has_role_in_tenant", {
    _user_id: userId,
    _tenant_id: tenantId,
    _role: role,
  });
  return !!data;
}

async function exigirGestor(supabase: any, userId: string, tenantId: string) {
  const admin = await temPapel(supabase, userId, tenantId, "admin");
  const { data: superAdmin } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (!admin && !superAdmin) {
    throw new Error("Apenas administradores podem gerenciar a consulta de crédito");
  }
}

// Quem pode disparar consulta (custa e expõe dado pessoal): admin, broker
// (quem conduz a locação), financeiro e super_admin.
async function exigirQuemConsulta(supabase: any, userId: string, tenantId: string) {
  const papeis = await Promise.all(
    ["admin", "broker", "financeiro"].map((r) => temPapel(supabase, userId, tenantId, r)),
  );
  // super_admin (plataforma) também pode consultar, como nos demais módulos.
  const { data: superAdmin } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (!papeis.some(Boolean) && !superAdmin) {
    throw new Error("Seu perfil não tem permissão para consultar crédito");
  }
}

// Leitura da configuração com service role (o config é cifrado, mas o
// filtro por tenant é feito aqui explicitamente).
async function lerLinhaCredito(tenantId: string): Promise<LinhaCredito | null> {
  const { data, error } = await (supabaseAdmin as any)
    .from("tenant_integracoes_financeiras")
    .select("id,nome_exibicao,provider,config,ativo")
    .eq("tenant_id", tenantId)
    .eq("tipo", TIPO)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar a configuração de crédito.");
  return (data as LinhaCredito | null) ?? null;
}

// ─── Schemas (Zod, validação no servidor) ─────────────────────────────────

export const salvarCreditoInput = z.object({
  provedor: z.enum(PROVEDORES_CREDITO),
  ambiente: z.enum(["sandbox", "producao"]),
  // Vazio/ausente = manter a chave já salva. Nunca exibida de volta.
  apiKey: z
    .string()
    .trim()
    .max(300, "Chave de API muito longa")
    .regex(/^[\x21-\x7E]*$/, "Chave contém caracteres inválidos")
    .refine((v) => v === "" || v.length >= 10, "Chave de API muito curta")
    .optional(),
  nomeExibicao: z.string().trim().min(2, "Informe um nome").max(80),
  ativo: z.boolean(),
});

export type SalvarCreditoInput = z.infer<typeof salvarCreditoInput>;

export const consultarCreditoInput = z.object({
  cpf: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => isValidCPF(v), "CPF inválido"),
  // Consentimento explícito do titular: sem ele, a consulta não acontece.
  consentimento: z.literal(true, {
    errorMap: () => ({ message: "É preciso registrar o consentimento do titular." }),
  }),
  parteId: z.string().uuid().nullable().optional(),
});

export type ConsultarCreditoInput = z.input<typeof consultarCreditoInput>;

// ─── Tipos de retorno (sem segredos) ──────────────────────────────────────

export type CreditoConfigView = {
  existe: boolean;
  ativo: boolean;
  provedor: ProvedorCredito;
  provedorNome: string;
  nomeExibicao: string;
  ambiente: "sandbox" | "producao";
  apiKeyMascarada: string | null;
};

export type ConsultaCreditoView = {
  consultaId: string | null;
  provedor: ProvedorCredito;
  provedorNome: string;
  simulado: boolean;
  resultado: ResultadoCredito;
};

// ─── Server functions ─────────────────────────────────────────────────────

export const obterConfigCredito = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CreditoConfigView> => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenantId(supabase, userId);
    await exigirGestor(supabase, userId, tenantId);
    const linha = await lerLinhaCredito(tenantId);
    const cfg: CreditoConfigJson = linha?.config ?? {};
    const provedor = (linha?.provider as ProvedorCredito) ?? "simulacao";

    return {
      existe: !!linha,
      ativo: linha?.ativo ?? false,
      provedor,
      provedorNome: PROVEDOR_CREDITO_NOME[provedor] ?? PROVEDOR_CREDITO_NOME.simulacao,
      nomeExibicao: linha?.nome_exibicao ?? PROVEDOR_CREDITO_NOME[provedor],
      ambiente: cfg.ambiente ?? "sandbox",
      apiKeyMascarada: cfg.api_key_enc && cfg.api_key_last4 ? `••••${cfg.api_key_last4}` : null,
    };
  });

export const salvarConfigCredito = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(salvarCreditoInput)
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenantId(supabase, userId);
    await exigirGestor(supabase, userId, tenantId);

    const linha = await lerLinhaCredito(tenantId);
    const atual: CreditoConfigJson = linha?.config ?? {};

    const precisaChave =
      data.provedor === "asaas_serasa" ||
      data.provedor === "locacheck" ||
      data.provedor === "outro";
    let apiKeyEnc = atual.api_key_enc ?? null;
    let last4 = atual.api_key_last4 ?? null;
    if (data.apiKey) {
      apiKeyEnc = await cifrarSegredoCredito(data.apiKey);
      last4 = data.apiKey.slice(-4);
    }
    if (data.provedor === "simulacao") {
      // Simulação não usa credencial: não guarda chave antiga.
      apiKeyEnc = null;
      last4 = null;
    }
    if (data.ativo && precisaChave && !apiKeyEnc) {
      throw new Error("Informe a chave de API do provedor antes de ativar a consulta.");
    }

    const config: CreditoConfigJson = {
      ambiente: data.ambiente,
      api_key_enc: apiKeyEnc,
      api_key_last4: last4,
    };

    const erroSalvar = new Error("Não foi possível salvar a configuração de crédito.");
    const db = supabase as any;

    if (linha) {
      const { error } = await db
        .from("tenant_integracoes_financeiras")
        .update({
          provider: data.provedor,
          nome_exibicao: data.nomeExibicao,
          config,
          ativo: data.ativo,
        })
        .eq("id", linha.id)
        .eq("tenant_id", tenantId);
      if (error) throw erroSalvar;
    } else {
      const { error } = await db.from("tenant_integracoes_financeiras").insert({
        tenant_id: tenantId,
        tipo: TIPO,
        provider: data.provedor,
        nome_exibicao: data.nomeExibicao,
        config,
        ativo: data.ativo,
        created_by: userId,
      });
      if (error) throw erroSalvar;
    }

    return { ok: true };
  });

export const testarConexaoCredito = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TesteConexaoCredito> => {
    const { supabase, userId } = context;
    const tenantId = await resolveTenantId(supabase, userId);
    await exigirGestor(supabase, userId, tenantId);

    const linha = await lerLinhaCredito(tenantId);
    const provedor = (linha?.provider as ProvedorCredito) ?? "simulacao";
    const cfg: CreditoConfigJson = linha?.config ?? {};

    let apiKey: string | null = null;
    if (cfg.api_key_enc) {
      try {
        apiKey = await decifrarSegredoCredito(cfg.api_key_enc);
      } catch {
        return {
          conectado: false,
          mensagem: "Não foi possível ler a chave salva. Informe a chave novamente e salve.",
        };
      }
    }

    try {
      const adaptador = criarAdaptadorCredito({
        provedor,
        apiKey,
        ambiente: cfg.ambiente ?? "sandbox",
      });
      return await adaptador.testarConexao();
    } catch (err) {
      return {
        conectado: false,
        mensagem: err instanceof Error ? err.message : "Falha ao testar o provedor.",
      };
    }
  });

// Consulta de um locatário (chamada pelo wizard de locação e pela análise de risco).
export const consultarCreditoLocatario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(consultarCreditoInput)
  .handler(async ({ context, data }): Promise<ConsultaCreditoView> => {
    const { supabase, userId } = context;
    const db = supabase as any;
    const tenantId = await resolveTenantId(supabase, userId);
    await exigirQuemConsulta(supabase, userId, tenantId);

    const cpf = data.cpf;
    const consentimentoEm = new Date().toISOString();

    // Parte precisa ser do mesmo tenant (RLS do usuário). Senão, grava sem vínculo.
    let parteId: string | null = null;
    if (data.parteId) {
      const { data: parte } = await db
        .from("contrato_partes")
        .select("id")
        .eq("id", data.parteId)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      parteId = (parte?.id as string | undefined) ?? null;
    }

    // Sem provedor configurado (ou inativo) = simulação rotulada.
    const linha = await lerLinhaCredito(tenantId);
    const provedorConfigurado = linha?.ativo
      ? ((linha.provider as ProvedorCredito) ?? "simulacao")
      : "simulacao";

    let apiKey: string | null = null;
    if (provedorConfigurado !== "simulacao" && linha?.config?.api_key_enc) {
      try {
        apiKey = await decifrarSegredoCredito(linha.config.api_key_enc);
      } catch {
        throw new Error(
          "Não foi possível ler a chave do provedor de crédito. Reconfigure em Integrações.",
        );
      }
    }

    const adaptador = criarAdaptadorCredito({
      provedor: provedorConfigurado,
      apiKey,
      ambiente: linha?.config?.ambiente ?? "sandbox",
    });
    const resultado = await adaptador.consultar(cpf);

    // Log LGPD: CPF mascarado, provedor, finalidade e consentimento.
    const cpfMascarado = `${cpf.slice(0, 3)}.***.***-${cpf.slice(9)}`;
    const { data: registro, error } = await db
      .from("consultas_credito")
      .insert({
        tenant_id: tenantId,
        usuario_id: userId,
        parte_id: parteId,
        cpf_mascarado: cpfMascarado,
        provedor: adaptador.provedor,
        resultado,
        consentimento_em: consentimentoEm,
        finalidade: "locacao",
      })
      .select("id")
      .single();
    if (error) {
      throw new Error(
        "A consulta foi feita, mas não foi possível registrar o log de auditoria. Não repita a consulta sem verificar com o suporte.",
      );
    }

    return {
      consultaId: (registro?.id as string | undefined) ?? null,
      provedor: adaptador.provedor,
      provedorNome: PROVEDOR_CREDITO_NOME[adaptador.provedor],
      simulado: resultado.simulado,
      resultado,
    };
  });
