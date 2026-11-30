import { createFileRoute } from "@tanstack/react-router";
import { moderarLoteProprietarios } from "@/lib/proprietarioModeracao.functions";

// Moderação automática dos anúncios de proprietário PF em 'em_analise' (lote).
// Aprova, rejeita com motivos, ou mantém em análise em falha técnica (nunca aprova por falha).
//
// Agendamento: NÃO agendado. Só deve ser agendado em produção com aprovação explícita,
// mesmo padrão de planos-inadimplencia (pg_cron chamando a rota com a apikey):
//   SELECT cron.schedule('moderacao-proprietarios-15min', '*/15 * * * *', $cron$
//     SELECT net.http_post(
//       url := '<APP_URL>/api/public/cron/moderacao-proprietarios',
//       headers := jsonb_build_object('Content-Type','application/json','apikey','<SUPABASE_PUBLISHABLE_KEY>'),
//       body := '{}'::jsonb);
//   $cron$);
//
// Autenticação: apikey = SUPABASE_PUBLISHABLE_KEY, igual aos demais crons.
// Sem a chave configurada, a rota responde 401 (nunca fica aberta).

const LIMITE_MAXIMO = 50;

export const Route = createFileRoute("/api/public/cron/moderacao-proprietarios")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey") ?? "";
        const expected =
          process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";
        if (!expected || expected.length < 20 || apikey !== expected) {
          return new Response("Unauthorized", { status: 401 });
        }

        let limite = 20;
        try {
          const corpo = (await request.json()) as { limite?: unknown };
          if (typeof corpo?.limite === "number") {
            limite = Math.min(Math.max(Math.floor(corpo.limite), 1), LIMITE_MAXIMO);
          }
        } catch {
          // Corpo vazio ou inválido: usa o lote padrão.
        }

        try {
          const resumo = await moderarLoteProprietarios(limite);
          return Response.json({ ok: true, ...resumo });
        } catch (error) {
          console.error("[cron moderacao-proprietarios] falha:", (error as Error)?.message);
          return Response.json({ ok: false, error: "falha ao processar a fila" }, { status: 500 });
        }
      },
    },
  },
});
