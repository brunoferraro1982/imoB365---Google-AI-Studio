import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { descricaoValida, MENSAGEM_DESCRICAO_OBRIGATORIA } from "@/lib/descricaoAnuncio";

// IP do aceite vem SEMPRE do servidor, nunca do cliente. Preferência: X-Real-IP
// (o nginx da VPS define a partir do socket, não é controlado pelo cliente);
// fallback: primeiro item de X-Forwarded-For. Só aceita um IP bem formado,
// porque a coluna aceites_termos.ip é inet e um valor inválido derrubaria o aceite.
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^[0-9a-fA-F:.]{2,45}$/;

function ipDaRequisicao(): string | undefined {
  const headers = getRequest()?.headers;
  const candidatos = [
    headers?.get("x-real-ip")?.trim(),
    headers?.get("x-forwarded-for")?.split(",")[0]?.trim(),
  ];
  for (const ip of candidatos) {
    if (!ip) continue;
    if (IPV4.test(ip) || (IPV6.test(ip) && ip.includes(":"))) return ip;
  }
  return undefined;
}

function userAgentDaRequisicao(): string | undefined {
  const ua = getRequest()?.headers.get("user-agent");
  return ua ? ua.slice(0, 512) : undefined;
}

const concluirInput = z.object({
  cpf: z.string().regex(/^\d{11}$/, "CPF deve ter 11 dígitos"),
  telefone: z.string().regex(/^\d{10,11}$/, "Telefone inválido"),
  aceiteTermos: z.literal(true),
  // Versão exibida ao usuário (vinda de termos_vigentes); conferida contra a vigente no servidor.
  versaoTermos: z.number().int().positive(),
});

/**
 * Conclui o cadastro do proprietário PF para a sessão atual, em três passos
 * (cada RPC valida a própria regra, com o JWT do usuário, então auth.uid() é real):
 *   1. registrar_aceite_termos: aceite dos Termos do Proprietário com IP e user-agent do servidor
 *   2. cadastrar_cpf_proprietario: CPF (DV, único) e telefone
 *   3. become_proprietario: muda profiles.tipo_usuario para 'proprietario'
 * Os passos 1 e 2 são idempotentes: repetir após uma falha no passo seguinte é seguro.
 */
export const concluirCadastroProprietario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(concluirInput)
  .handler(async ({ context, data }) => {
    const { supabase } = context;

    const { data: vigentes, error: erroVigente } = await supabase.rpc("termos_vigentes", {
      p_tipo: "proprietario",
    });
    if (erroVigente) throw new Error(erroVigente.message);
    const vigente = Array.isArray(vigentes) ? vigentes[0] : undefined;
    if (!vigente || vigente.versao !== data.versaoTermos) {
      throw new Error(
        "Os Termos do Proprietário foram atualizados. Releia e aceite a versão atual.",
      );
    }

    const { error: erroAceite } = await supabase.rpc("registrar_aceite_termos", {
      p_tipo: "proprietario",
      p_versao: data.versaoTermos,
      p_ip: ipDaRequisicao(),
      p_user_agent: userAgentDaRequisicao(),
    });
    if (erroAceite) throw new Error(erroAceite.message);

    const { error: erroCpf } = await supabase.rpc("cadastrar_cpf_proprietario", {
      p_cpf: data.cpf,
      p_telefone: data.telefone,
    });
    if (erroCpf) throw new Error(erroCpf.message);

    const { error: erroBecome } = await supabase.rpc("become_proprietario");
    if (erroBecome) throw new Error(erroBecome.message);

    return { ok: true as const };
  });

/**
 * Envia o anúncio do proprietário PF para análise. A descrição é conferida aqui,
 * no servidor, lendo o imóvel com a sessão do próprio usuário (RLS): mesmo que a
 * tela seja burlada, o anúncio sem descrição mínima não chega à análise.
 * A RPC proprietario_enviar_para_analise continua valendo as demais regras (dono, aceite, fotos).
 */
export const enviarAnuncioParaAnalise = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      imovelId: z.string().uuid(),
      aceiteVersaoId: z.string().uuid(),
    }),
  )
  .handler(async ({ context, data }) => {
    const { supabase } = context;

    const { data: imovel, error: erroImovel } = await supabase
      .from("imoveis")
      .select("descricao")
      .eq("id", data.imovelId)
      .maybeSingle();
    if (erroImovel) throw new Error(erroImovel.message);
    if (!imovel) throw new Error("Imóvel não encontrado.");
    if (!descricaoValida(imovel.descricao)) throw new Error(MENSAGEM_DESCRICAO_OBRIGATORIA);

    const { error } = await supabase.rpc("proprietario_enviar_para_analise", {
      p_imovel_id: data.imovelId,
      p_aceite_imovel_versao_id: data.aceiteVersaoId,
    });
    if (error) throw new Error(error.message);

    return { ok: true as const };
  });
