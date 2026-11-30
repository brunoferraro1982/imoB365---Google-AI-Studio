-- Remove EXECUTE de visitantes (anon/PUBLIC) em funções SECURITY DEFINER que não
-- são chamadas pelo navegador de visitantes. Para cada uma, o chamador legítimo
-- foi verificado no src/ e no banco antes da revogação:
--
--  * enqueue_email / read_email_batch / delete_email: fila de e-mail. Chamadas só
--    por supabaseAdmin (crons em src/routes/api.public.cron.*) e pela fila
--    src/routes/lovable/email/queue/process.ts (service_role). Antes, qualquer
--    visitante podia enfileirar e-mail arbitrário a partir do domínio da imoB365.
--    authenticated também é revogado (nenhum fluxo de usuário chama).
--  * cron_expire_trials / cron_snapshot_tenant_usage: só crons (service_role /
--    pg_cron, que roda como postgres).
--  * registrar_evento_lead / _recalcular_scores / enqueue_webhook /
--    garantir_funil_padrao: só chamadas internas por triggers SECURITY DEFINER
--    (tg_score_*, tg_webhook_*, tg_leads_funil_*) e recalcular_scores_tenant. Nestas,
--    a checagem de EXECUTE usa o dono da função (postgres), não o visitante.
--  * assign_lead_round_robin: chamada por public_create_lead,
--    public_create_tenant_lead e public_solicitar_visita (SECURITY DEFINER, que
--    executam como dono) e por src/lib/leads.functions.ts (authenticated, mantido).
--    anon é revogado; o formulário público continua funcionando.
--  * compute_lead_matches: chamada pela UI autenticada (LeadPreferenciasMatch.tsx).
--    Só anon/PUBLIC são revogados.
--
-- Não houve dependência de visitante anônimo em nenhuma dessas funções.

-- E-mail (fila): sem nenhum papel de usuário final.
REVOKE EXECUTE ON FUNCTION public.enqueue_email(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.read_email_batch(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_email(text, bigint) FROM PUBLIC, anon, authenticated;

-- Crons e chamadas internas por trigger.
REVOKE EXECUTE ON FUNCTION public.cron_expire_trials() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cron_snapshot_tenant_usage() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.registrar_evento_lead(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_webhook(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._recalcular_scores(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.garantir_funil_padrao(uuid) FROM PUBLIC, anon, authenticated;

-- Chamadas por usuário autenticado (mantém authenticated) ou por funções públicas
-- SECURITY DEFINER (executam como dono): só anon/PUBLIC saem.
REVOKE EXECUTE ON FUNCTION public.assign_lead_round_robin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.compute_lead_matches(uuid) FROM PUBLIC, anon;
