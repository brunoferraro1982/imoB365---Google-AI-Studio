import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { mensagemBloqueioExclusaoImovel, type ContratoVinculadoImovel } from "@/lib/imovelExclusao";

const excluirPayload = z.object({ imovelId: z.string().uuid() });

// Resposta da função `excluir_imovel_se_sem_locacao` (migração 20261227100000).
const respostaRpc = z.object({
  ok: z.boolean(),
  vinculos: z
    .array(
      z.object({
        id: z.string(),
        numero: z.string().nullable(),
        tipo: z.string(),
        status: z.string(),
      }),
    )
    .optional(),
});

// Exclui um imóvel SOMENTE se nenhum contrato/locação não-encerrado o referencia.
//
// Verificação e exclusão acontecem na MESMA transação, dentro da função SQL
// `excluir_imovel_se_sem_locacao`: ela trava a linha do imóvel (FOR UPDATE), checa os
// contratos e apaga. Um contrato inserido em paralelo espera o lock e, depois do commit,
// a FK falha em vez de ficar com imovel_id nulo (FK ON DELETE SET NULL).
//
// - A função roda como SECURITY INVOKER: usa o JWT do usuário e a RLS. O tenant vem da
//   própria linha do imóvel, nunca do cliente.
// - Regra de bloqueio: espelha `src/lib/imovelExclusao.ts` (só cancelado/encerrado são definitivos).
export const excluirImovel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(excluirPayload)
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const { data: resposta, error } = await context.supabase.rpc("excluir_imovel_se_sem_locacao", {
      p_imovel_id: data.imovelId,
    });
    if (error) throw new Error(error.message);

    const parsed = respostaRpc.safeParse(resposta);
    if (!parsed.success) throw new Error("Resposta inesperada ao excluir o imóvel");

    if (!parsed.data.ok) {
      const bloqueantes: ContratoVinculadoImovel[] = (parsed.data.vinculos ?? []).map((v) => ({
        id: v.id,
        numero: v.numero,
        tipo: v.tipo,
        status: v.status,
      }));
      throw new Error(mensagemBloqueioExclusaoImovel(bloqueantes));
    }

    return { ok: true };
  });
