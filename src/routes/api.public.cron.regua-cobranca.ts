import { createFileRoute } from "@tanstack/react-router";
import { executarReguaCobranca } from "@/lib/reguaCobranca.functions";

// Régua de cobrança por WhatsApp (locação). Roda uma vez por dia via pg_cron
// (agendamento ainda não criado — precisa de migração própria). Protegida pelo
// mesmo cabeçalho `apikey` dos demais crons (SUPABASE_PUBLISHABLE_KEY).
//
// Para cada tenant com a régua ativa e o canal WhatsApp ativo, envia a cobrança
// das parcelas de locação abertas cujo vencimento cai em: N dias antes (lembrete),
// hoje (vencimento) ou X dias atrás (atraso). Limite de envios por execução em
// LIMITE_ENVIOS_POR_EXECUCAO; cada envio tem timeout próprio.

export const Route = createFileRoute("/api/public/cron/regua-cobranca")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey") ?? "";
        const expected =
          process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";
        if (!expected || expected.length < 20 || apikey !== expected) {
          return new Response("Unauthorized", { status: 401 });
        }

        try {
          const resumo = await executarReguaCobranca();
          return Response.json({ ok: true, ...resumo });
        } catch (err) {
          console.error("[cron/regua-cobranca] falha na execução", err);
          return Response.json({ ok: false, erro: "Falha na execução da régua" }, { status: 500 });
        }
      },
    },
  },
});
