import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
import {
  contratosImpeditivosExclusao,
  mensagemBloqueioExclusaoImovel,
  type ContratoVinculadoImovel,
} from "@/lib/imovelExclusao";

const excluirPayload = z.object({ imovelId: z.string().uuid() });

// Exclui um imóvel SOMENTE se nenhum contrato/locação não-encerrado o referencia.
//
// - Verificação no servidor (a checagem da tela não basta).
// - Leitura do imóvel com o JWT do usuário (RLS): se ele não enxerga o imóvel, não exclui.
//   O tenant_id vem da linha do imóvel, nunca do cliente.
// - Vínculos: lidos com service role (`supabaseAdmin`) filtrando pelo tenant_id do imóvel,
//   para que nenhuma restrição de RLS de contratos esconda um vínculo real e permita
//   excluir um imóvel que ainda tem locação.
// - Nada é apagado em cascata: a exclusão é só do próprio imóvel, e só quando não há vínculo.
// - Limitação: check e delete não são atômicos. Um contrato criado entre os dois passos
//   pode ter o imóvel apagado (FK ON DELETE SET NULL). A janela é mínima, mas não zero.
export const excluirImovel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(excluirPayload)
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const sb = context.supabase;

    const { data: imovel, error: errImovel } = await sb
      .from("imoveis")
      .select("id,tenant_id")
      .eq("id", data.imovelId)
      .maybeSingle();
    if (errImovel) throw new Error(errImovel.message);
    if (!imovel) throw new Error("Imóvel não encontrado");

    const { data: vinculos, error: errVinculos } = await supabaseAdmin
      .from("contratos")
      .select("id,numero,tipo,status")
      .eq("imovel_id", imovel.id)
      .eq("tenant_id", imovel.tenant_id);
    if (errVinculos) throw new Error(errVinculos.message);

    const bloqueantes = contratosImpeditivosExclusao((vinculos ?? []) as ContratoVinculadoImovel[]);
    if (bloqueantes.length > 0) {
      throw new Error(mensagemBloqueioExclusaoImovel(bloqueantes));
    }

    // `.select("id")` revela exclusão silenciosamente bloqueada por RLS (0 linhas, sem erro).
    const { data: apagados, error: errDelete } = await sb
      .from("imoveis")
      .delete()
      .eq("id", imovel.id)
      .eq("tenant_id", imovel.tenant_id)
      .select("id");
    if (errDelete) throw new Error(errDelete.message);
    if (!apagados || apagados.length === 0) {
      throw new Error("Não foi possível excluir o imóvel");
    }

    return { ok: true };
  });
