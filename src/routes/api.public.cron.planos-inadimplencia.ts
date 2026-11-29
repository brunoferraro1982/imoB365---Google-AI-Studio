import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  DIAS_GRACA_INADIMPLENCIA,
  PLANO_GRATUITO_SLUG,
  STATUS_PAGAMENTO_EM_ATRASO,
  executarRebaixamentos,
  type TenantInadimplente,
} from "@/lib/planosInadimplencia";

// Job diário: rebaixa para o plano Free os tenants com plano pago em atraso/cancelado
// há mais de DIAS_GRACA_INADIMPLENCIA dias, grava auditoria e avisa os admins por e-mail.
//
// Agendamento (pg_cron, mesmo padrão de expire-trials, a ser feito manualmente na
// instância alvo — NÃO agendar em dev apontando para a URL de produção):
//   SELECT cron.schedule('planos-inadimplencia-diario', '30 6 * * *', $cron$
//     SELECT net.http_post(
//       url := '<APP_URL>/api/public/cron/planos-inadimplencia',
//       headers := jsonb_build_object('Content-Type','application/json','apikey','<SUPABASE_PUBLISHABLE_KEY>'),
//       body := '{}'::jsonb);
//   $cron$);
//
// Autenticação: mesmo segredo dos crons existentes (apikey = SUPABASE_PUBLISHABLE_KEY).
// Sem a chave configurada, a rota responde 401 (nunca fica aberta).

function emailHtml(opts: { nome: string; link: string }) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1a1a1a">
    <h2 style="margin:0 0 12px">Seu plano imob365 mudou para o Free</h2>
    <p style="color:#555">Olá, ${opts.nome}!</p>
    <p style="color:#555">Identificamos que o pagamento da assinatura do seu plano imob365 está em atraso,
    ou a assinatura foi cancelada, há mais de ${DIAS_GRACA_INADIMPLENCIA} dias. Por isso, sua conta passou para o plano Free.</p>
    <p style="color:#555;margin-bottom:4px">O que muda:</p>
    <ul style="color:#555;margin-top:4px">
      <li>Seus imóveis, contratos, locações e dados continuam guardados.</li>
      <li>Os recursos do plano pago ficam indisponíveis até a regularização.</li>
      <li>Não é possível criar contratos novos enquanto o plano não inclui o módulo jurídico.</li>
    </ul>
    <p style="color:#555">Para voltar a usar os recursos do seu plano, regularize a assinatura pelo botão abaixo.</p>
    <p style="text-align:center;margin:24px 0">
      <a href="${opts.link}" style="display:inline-block;background:#f2622c;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600">Escolher um plano</a>
    </p>
    <p style="color:#555">Se o pagamento já foi feito, responda a este e-mail ou fale com a gente em /contato, que verificamos.</p>
    <p style="color:#555">Equipe imob365</p>
  </div>`;
}

export const Route = createFileRoute("/api/public/cron/planos-inadimplencia")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey") ?? "";
        const expected =
          process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";
        if (!expected || expected.length < 20 || apikey !== expected) {
          return new Response("Unauthorized", { status: 401 });
        }

        const baseUrl = process.env.APP_URL || process.env.SITE_URL || new URL(request.url).origin;

        const { data, error } = await supabaseAdmin
          .from("tenants")
          .select("id, nome, plano_slug, payment_status, pagamento_pendencia_desde")
          .in("payment_status", [...STATUS_PAGAMENTO_EM_ATRASO])
          .neq("plano_slug", PLANO_GRATUITO_SLUG);
        if (error) {
          console.error("Erro ao listar tenants inadimplentes", error);
          return Response.json({ error: error.message }, { status: 500 });
        }

        const candidatos: TenantInadimplente[] = (data ?? []).map((t) => ({
          id: t.id,
          planoSlug: t.plano_slug,
          paymentStatus: t.payment_status,
          pendenciaDesde: t.pagamento_pendencia_desde,
        }));
        const nomes = new Map((data ?? []).map((t) => [t.id, t.nome as string | null]));

        const resultado = await executarRebaixamentos(candidatos, new Date(), {
          // Condicionado ao plano e status lidos: se já mudou, não altera nada.
          aplicarRebaixamento: async (t) => {
            const { data: linhas, error: eUpd } = await supabaseAdmin
              .from("tenants")
              .update({ plano_slug: PLANO_GRATUITO_SLUG })
              .eq("id", t.id)
              .eq("plano_slug", t.planoSlug ?? "")
              .eq("payment_status", t.paymentStatus ?? "")
              .select("id");
            if (eUpd) throw new Error(eUpd.message);
            return (linhas ?? []).length > 0;
          },
          registrarAuditoria: async (t) => {
            const { error: eAud } = await supabaseAdmin.from("audit_log").insert({
              tenant_id: t.id,
              user_id: null,
              action: "plano.rebaixado_inadimplencia",
              entity: "tenant",
              entity_id: t.id,
              metadata: {
                plano_anterior: t.planoSlug,
                plano_novo: PLANO_GRATUITO_SLUG,
                payment_status: t.paymentStatus,
                pagamento_pendencia_desde: t.pendenciaDesde,
                dias_graca: DIAS_GRACA_INADIMPLENCIA,
                origem: "cron:planos-inadimplencia",
              },
            });
            if (eAud) throw new Error(eAud.message);
          },
          notificarAdmins: async (t) => {
            const { data: roles } = await supabaseAdmin
              .from("user_roles")
              .select("user_id")
              .eq("tenant_id", t.id)
              .eq("role", "admin");
            let enviados = 0;
            for (const r of roles ?? []) {
              const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(r.user_id);
              const email = authUser?.user?.email;
              if (!email) continue;
              const { data: profile } = await supabaseAdmin
                .from("profiles")
                .select("nome")
                .eq("id", r.user_id)
                .maybeSingle();
              await supabaseAdmin.rpc("enqueue_email", {
                queue_name: "transactional_emails",
                payload: {
                  to: email,
                  subject: "Seu plano imob365 mudou para o Free",
                  html: emailHtml({
                    nome: profile?.nome ?? nomes.get(t.id) ?? "",
                    link: `${baseUrl}/app/contratacao`,
                  }),
                  label: "plano_rebaixado_inadimplencia",
                  sender_domain: "notify.imob365.com.br",
                  from: "imob365 <no-reply@notify.imob365.com.br>",
                  purpose: "transactional",
                  message_id: crypto.randomUUID(),
                },
              } as any);
              enviados++;
            }
            return enviados;
          },
        });

        return Response.json({ ok: true, ...resultado });
      },
    },
  },
});
