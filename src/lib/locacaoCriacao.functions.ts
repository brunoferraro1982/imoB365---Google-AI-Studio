import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { criarLocacaoSchema } from "@/lib/locacaoCriacao";

// Cria imóvel (quando novo) + locação + partes + garantia + parcelas em UMA transação.
//
// Chama a RPC `criar_imovel_e_locacao` (migração 20261228130000). Qualquer falha desfaz tudo:
// não existe compensação no client e não sobra imóvel órfão.
//
// - SECURITY INVOKER: a RPC roda com o JWT do usuário (`context.supabase`), então a RLS de cada
//   tabela continua valendo. O tenant vem do payload, mas cada INSERT é checado pela RLS.
// - Validação: Zod (`criarLocacaoSchema`) antes de qualquer chamada. Campos extras são descartados.
export const criarImovelELocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(criarLocacaoSchema)
  .handler(async ({ context, data }): Promise<{ contratoId: string; imovelId: string }> => {
    const { data: resposta, error } = await context.supabase.rpc("criar_imovel_e_locacao", {
      p_tenant_id: data.tenantId,
      p_imovel: data.imovel ? (data.imovel as Json) : undefined,
      p_imovel_id: data.imovelId,
      p_contrato: data.contrato as Json,
      p_partes: data.partes as Json,
      p_garantia:
        data.garantia && data.garantia.tipo !== "nenhuma" ? (data.garantia as Json) : null,
      p_parcelas: data.parcelas as Json,
    });

    if (error) {
      if (error.code === "P0002") throw new Error("Imóvel não encontrado");
      if (error.code === "42501") {
        throw new Error("Você não tem permissão para cadastrar locações neste tenant.");
      }
      throw new Error(error.message);
    }

    const r = resposta as { contrato_id?: string; imovel_id?: string } | null;
    if (!r?.contrato_id || !r.imovel_id) {
      throw new Error("Resposta inesperada ao cadastrar a locação");
    }
    return { contratoId: r.contrato_id, imovelId: r.imovel_id };
  });
