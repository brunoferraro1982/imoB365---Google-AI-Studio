import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { BUCKET_FOTOS_PF } from "@/lib/proprietarioFotos";

// Job diário: exclui rascunhos de anúncio criados por CLIENTE que não receberam o
// aceite dos Termos do Proprietário em 3 dias (imoveis.rascunho_expira_em < now()).
//
// O banco faz a exclusão das linhas (limpar_rascunhos_cliente_expirados, migração
// 20261231340000), que nunca apaga imóvel com aceite nem publicado. Esta rota remove
// em seguida os arquivos do bucket PRIVADO proprietario-fotos, porque o banco não
// consegue apagar objetos do Storage: usa a lista de caminhos devolvida pela função e
// também lista o prefixo proprietario/<uid>/<imovel_id>/ para pegar sobras.
//
// Agendamento (pg_cron, mesmo padrão dos outros crons). Agendar SOMENTE na instância
// alvo (produção, com aprovação): NÃO agendar em dev apontando para a URL de produção,
// porque a rota apagaria dados de produção.
//   SELECT cron.schedule('rascunhos-expirados-diario', '0 3 * * *', $cron$
//     SELECT net.http_post(
//       url := '<APP_URL>/api/public/cron/rascunhos-expirados',
//       headers := jsonb_build_object('Content-Type','application/json','apikey','<SUPABASE_PUBLISHABLE_KEY>'),
//       body := '{}'::jsonb);
//   $cron$);
//
// Autenticação: mesmo segredo dos crons existentes (apikey = SUPABASE_PUBLISHABLE_KEY).
// Sem a chave configurada, a rota responde 401 (nunca fica aberta).

type ObjetoRascunho = {
  imovel_id: string;
  uid: string | null;
  paths: string[] | null;
};

const LOTE_LIST = 1000;

export const Route = createFileRoute("/api/public/cron/rascunhos-expirados")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey") ?? "";
        const expected =
          process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";
        if (!expected || expected.length < 20 || apikey !== expected) {
          return new Response("Unauthorized", { status: 401 });
        }

        // Exclui as linhas (dentro do banco, com as salvaguardas da função).
        // RPC fora de types.ts (migração 20261231340000): cast até regenerar os tipos.
        const { data, error } = await (supabaseAdmin as any).rpc(
          "limpar_rascunhos_cliente_expirados",
        );
        if (error) {
          console.error("Erro ao limpar rascunhos expirados", error);
          return Response.json({ error: error.message }, { status: 500 });
        }

        const resultado = (data ?? { removidos: 0, objetos: [] }) as {
          removidos: number;
          objetos: ObjetoRascunho[];
        };

        // Remove os arquivos do bucket privado. Falha de Storage não desfaz a exclusão
        // das linhas (já commitada); o erro é registrado para reprocessamento manual.
        let arquivosRemovidos = 0;
        const falhas: string[] = [];
        for (const obj of resultado.objetos ?? []) {
          const caminhos = new Set<string>(obj.paths ?? []);
          if (obj.uid) {
            const prefixo = `proprietario/${obj.uid}/${obj.imovel_id}`;
            const { data: sobras, error: eList } = await supabaseAdmin.storage
              .from(BUCKET_FOTOS_PF)
              .list(prefixo, { limit: LOTE_LIST });
            if (eList) {
              falhas.push(`${prefixo}: ${eList.message}`);
            } else {
              for (const f of sobras ?? []) {
                if (f.name) caminhos.add(`${prefixo}/${f.name}`);
              }
            }
          }
          if (caminhos.size === 0) continue;
          const lista = [...caminhos];
          const { data: removidos, error: eRm } = await supabaseAdmin.storage
            .from(BUCKET_FOTOS_PF)
            .remove(lista);
          if (eRm) {
            falhas.push(`${obj.imovel_id}: ${eRm.message}`);
          } else {
            arquivosRemovidos += removidos?.length ?? 0;
          }
        }

        if (falhas.length > 0) {
          console.error("Rascunhos expirados: falha ao remover arquivos", falhas);
        }

        return Response.json({
          ok: true,
          rascunhosRemovidos: resultado.removidos ?? 0,
          arquivosRemovidos,
          falhasStorage: falhas.length,
        });
      },
    },
  },
});
