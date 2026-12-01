import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  mensagemBloqueioExclusaoImovel,
  mensagemErroExclusaoBanco,
  type ContratoVinculadoImovel,
} from "@/lib/imovelExclusao";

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
// - Só `admin` do tenant do imóvel e `super_admin` excluem; imóvel de proprietário (origem='proprietario')
//   só `super_admin`. Esta server function checa o papel
//   antes (resposta amigável); a função SQL checa de novo (é a barreira real).
// - A função é SECURITY DEFINER (migração 20261228100000): ela lê TODOS os contratos do imóvel,
//   inclusive os que a RLS de leitura esconderia do chamador. Por isso ela autoriza o auth.uid()
//   antes de qualquer leitura de contrato. O tenant vem da própria linha do imóvel, nunca do cliente.
// - Regra de bloqueio: espelha `src/lib/imovelExclusao.ts` (só cancelado/encerrado são definitivos).
export const excluirImovel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(excluirPayload)
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const { data: imovel, error: errImovel } = await context.supabase
      .from("imoveis")
      .select("tenant_id, origem")
      .eq("id", data.imovelId)
      .maybeSingle();
    if (errImovel) throw new Error(errImovel.message);
    if (!imovel) throw new Error("Imóvel não encontrado");

    const [{ data: ehSuperAdmin }, { data: ehAdmin }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
      context.supabase.rpc("has_role_in_tenant", {
        _user_id: context.userId,
        _tenant_id: imovel.tenant_id,
        _role: "admin",
      }),
    ]);
    if (!ehSuperAdmin && !ehAdmin) {
      throw new Error("Apenas administradores podem excluir imóveis.");
    }
    // Imóvel de proprietário (origem='proprietario'): só super_admin exclui. A função SQL
    // checa de novo (migração 20261231170000); esta checagem dá a mensagem amigável.
    if (imovel.origem === "proprietario" && !ehSuperAdmin) {
      throw new Error("Apenas super administradores podem excluir imóveis de proprietário.");
    }

    const { data: resposta, error } = await context.supabase.rpc("excluir_imovel_se_sem_locacao", {
      p_imovel_id: data.imovelId,
    });
    if (error) {
      const mensagemNegocio = mensagemErroExclusaoBanco(error);
      if (mensagemNegocio) throw new Error(mensagemNegocio);
      if (error.code === "42501") throw new Error("Apenas administradores podem excluir imóveis.");
      if (error.code === "P0002") throw new Error("Imóvel não encontrado");
      throw new Error(error.message);
    }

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
