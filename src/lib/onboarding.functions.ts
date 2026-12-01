import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
import { INTENCOES_CLIENTE } from "@/lib/clienteIntencao";

const onboardingInput = z.object({
  nome: z.string().min(1),
  telefone: z.string().optional(),
  tipo: z.enum(["corretor", "imobiliaria"]),
  creci: z.string().optional(),
  cnpj: z.string().optional(),
  imobiliariaNome: z.string().optional(),
  modulosInteresse: z.array(z.string()).min(1),
  cidadesAtuacao: z.array(z.string().trim().min(1).max(80)).max(3).optional(),
  regiaoAtuacao: z.string().trim().max(120).optional(),
});

export const MENSAGEM_PESSOA_FISICA =
  "Sua conta é de pessoa física, então o cadastro profissional não se aplica a ela. Para anunciar um imóvel, use Meus imóveis na sua área. O cadastro de corretor e de imobiliária é para quem atua profissionalmente no mercado.";

/**
 * Pessoa física (cliente ou anunciante) sem tenant. Não confia só no tipo do perfil:
 * anúncio ou linha em proprietarios_perfil também identifica o anunciante.
 */
async function ehPessoaFisicaNoServidor(
  userId: string,
  existing: { tipo_usuario: string | null; tenant_id: string | null } | null,
): Promise<boolean> {
  if (existing?.tenant_id) return false;
  if (existing?.tipo_usuario === "cliente" || existing?.tipo_usuario === "proprietario") {
    return true;
  }
  const [perfil, imovel] = await Promise.all([
    supabaseAdmin
      .from("proprietarios_perfil")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin
      .from("imoveis")
      .select("id")
      .eq("origem", "proprietario")
      .eq("proprietario_user_id", userId)
      .limit(1)
      .maybeSingle(),
  ]);
  return Boolean(perfil.data) || Boolean(imovel.data);
}

export const completeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onboardingInput)
  .handler(async ({ context, data }) => {
    const { userId } = context;

    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("tipo_usuario, aprovado, tenant_id")
      .eq("id", userId)
      .maybeSingle();

    if (existing?.tipo_usuario && existing?.aprovado && existing?.tenant_id) {
      return { success: true, already: true };
    }

    // Pessoa física (cliente ou anunciante) não vira profissional por esta tela: o
    // onboarding é só para corretor e imobiliária. Checa também o anúncio/perfil de
    // proprietário, caso o tipo do perfil esteja vazio ou fora de sincronia.
    if (await ehPessoaFisicaNoServidor(userId, existing ?? null)) {
      return {
        success: false,
        bloqueado: true as const,
        motivo: "pessoa_fisica" as const,
        mensagem: MENSAGEM_PESSOA_FISICA,
      };
    }

    const modulesCSV = data.modulosInteresse.join(",");

    // upsert (não update): se a linha em profiles nunca existiu — por
    // exemplo, o trigger de criação automática no signup não disparou —
    // um update() aqui afetaria silenciosamente 0 linhas, sem erro, e o
    // onboarding pareceria concluído com sucesso sem nada persistido.
    const { error: profileError } = await supabaseAdmin.from("profiles").upsert(
      {
        id: userId,
        nome: data.nome,
        telefone: data.telefone || null,
        tipo_usuario: data.tipo,
        plano_pretendido: modulesCSV,
        imobiliaria_nome: data.tipo === "imobiliaria" ? data.imobiliariaNome || null : null,
      },
      { onConflict: "id" },
    );

    if (profileError) throw new Error("Erro ao atualizar perfil: " + profileError.message);

    const metaUpdate: Record<string, unknown> = {
      modulos_interesse: data.modulosInteresse,
    };
    if (data.tipo === "corretor" && data.creci) metaUpdate.creci = data.creci;
    if (data.tipo === "imobiliaria" && data.cnpj) metaUpdate.cnpj = data.cnpj;

    await supabaseAdmin.auth.admin.updateUserById(userId, { user_metadata: metaUpdate });

    const { data: result, error: rpcError } = await supabaseAdmin.rpc("provision_trial_business", {
      p_user_id: userId,
      p_nome: data.nome,
      p_tipo: data.tipo,
      p_imob_nome: data.tipo === "imobiliaria" ? data.imobiliariaNome || undefined : undefined,
    });

    if (rpcError) throw new Error("Erro ao provisionar trial: " + rpcError.message);

    const tenantId = (result as { tenant_id?: string } | null)?.tenant_id;
    if (tenantId && (data.cidadesAtuacao?.length || data.regiaoAtuacao)) {
      // Não derruba o onboarding em caso de erro — tenant/role/módulos já
      // foram provisionados com sucesso; área de atuação é enriquecimento
      // opcional, editável depois no assistente de site.
      const { error: areaError } = await supabaseAdmin
        .from("tenants")
        .update({
          cidades_atuacao: data.cidadesAtuacao?.length ? data.cidadesAtuacao : null,
          regiao_atuacao: data.regiaoAtuacao || null,
        })
        .eq("id", tenantId);
      if (areaError) console.error("Erro ao salvar área de atuação:", areaError.message);
    }

    return { success: true, trial: result };
  });

const clientSignupInput = z.object({
  nome: z.string().min(1),
  // Opcional: o cadastro de proprietário PF coleta telefone; o de cliente comum, não.
  telefone: z
    .string()
    .regex(/^\d{10,11}$/)
    .optional(),
  // Opcional: intenção de compra/aluguel. Sem resposta, fica NULL (tratado como "ambos").
  intencao_cliente: z.enum(INTENCOES_CLIENTE).optional(),
});

// Cadastro de cliente final (comprador/locatário) — deliberadamente sem
// nenhum dos passos de completeOnboarding acima: não pede CRECI/CNPJ, não
// chama provision_trial_business (não cria tenant nem user_roles). Mesmo
// padrão de mercado das plataformas de referência (Zillow, Redfin,
// QuintoAndar): virar "profissional" é sempre um fluxo separado
// e posterior (aqui, completeOnboarding em si, acessível depois via
// "Anunciar Imóvel"), nunca uma etapa obrigatória do cadastro básico.
export const registerAsClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(clientSignupInput)
  .handler(async ({ context, data }) => {
    const { userId } = context;

    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("tipo_usuario, aprovado")
      .eq("id", userId)
      .maybeSingle();

    if (existing?.tipo_usuario) {
      // Já tem tipo definido (cliente, corretor ou imobiliária) — idempotente,
      // não sobrescreve um perfil profissional existente.
      return { success: true, already: true };
    }

    // Tipo 'cliente' + aprovado (auto-aprovação do cliente com plano gratuito).
    // A troca de tipo passa pelo protect_profile_privileged_cols como caminho
    // de servidor (service role); usuário comum não consegue fazer isso por UPDATE.
    const { error } = await supabaseAdmin.from("profiles").upsert(
      {
        id: userId,
        nome: data.nome,
        ...(data.telefone ? { telefone: data.telefone } : {}),
        tipo_usuario: "cliente",
        aprovado: true,
      },
      { onConflict: "id" },
    );

    if (error) throw new Error("Erro ao concluir cadastro: " + error.message);

    // Intenção (comprar/alugar/ambos): coluna nova fora dos tipos gerados. Opcional;
    // falha aqui não desfaz o cadastro (o cliente ajusta depois em /conta/perfil).
    if (data.intencao_cliente) {
      const { error: errIntencao } = await (supabaseAdmin.from("profiles") as any)
        .update({ intencao_cliente: data.intencao_cliente })
        .eq("id", userId);
      if (errIntencao) console.error("registerAsClient: intencao_cliente não gravada", errIntencao);
    }

    return { success: true };
  });
