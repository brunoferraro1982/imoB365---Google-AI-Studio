-- ============================================================
-- Planos: (1) bloqueio de CRIAÇÃO de contrato sem o módulo de contratos
--         (ou com trial expirado); leitura/edição seguem liberadas.
--         (2) marca desde quando o pagamento está em atraso/cancelado,
--         base da contagem de graça que rebaixa o tenant para Free.
--
-- Regras (espelham src/lib/planosContratos.ts e src/lib/planosInadimplencia.ts):
-- - Módulo de contratos = 'juridico' (tenant_modules.enabled).
--   O provisionamento (provision_tenant_modules) já desliga esse módulo no Free.
-- - Trial expirado = tenants.status = 'trial' AND trial_ends_at < now().
-- - Mudança de plano é feita pelo cron planos-inadimplencia (N = 7 dias).
--
-- Aplicação: manual, em dev e produção (migrations não são automáticas).
-- ============================================================

-- ---------- 1. Início da pendência de pagamento --------------------------
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS pagamento_pendencia_desde timestamptz;

-- Marca o instante em que payment_status ENTROU em 'paused'/'cancelled'
-- (o webhook do Mercado Pago grava o status da preapproval em payment_status).
-- Ao sair desses status (ex.: volta a 'authorized'), a marca é limpa.
CREATE OR REPLACE FUNCTION public.tg_marca_pendencia_pagamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.payment_status IN ('paused', 'cancelled') THEN
    IF OLD.payment_status IS DISTINCT FROM NEW.payment_status
       AND OLD.payment_status NOT IN ('paused', 'cancelled') THEN
      NEW.pagamento_pendencia_desde := now();
    ELSIF NEW.pagamento_pendencia_desde IS NULL THEN
      NEW.pagamento_pendencia_desde := now();
    END IF;
  ELSE
    NEW.pagamento_pendencia_desde := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_marca_pendencia_pagamento() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_marca_pendencia_pagamento ON public.tenants;
CREATE TRIGGER tg_marca_pendencia_pagamento
  BEFORE UPDATE OF payment_status ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_marca_pendencia_pagamento();

-- Backfill: tenants que já estão em atraso/cancelados contam a graça a partir do deploy.
UPDATE public.tenants
   SET pagamento_pendencia_desde = now()
 WHERE payment_status IN ('paused', 'cancelled')
   AND pagamento_pendencia_desde IS NULL;

-- ---------- 2. Situação do tenant para criação de contrato ---------------
-- Usada pelo servidor (contratos.functions.ts) e pela UI para mostrar o bloqueio.
-- Só devolve a situação do próprio tenant (membro) ou para super_admin.
CREATE OR REPLACE FUNCTION public.contrato_situacao_criacao(_tenant_id uuid)
RETURNS TABLE (
  situacao_status text,
  situacao_trial_ends_at timestamptz,
  situacao_modulo_contratos boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (
       EXISTS (SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid() AND p.tenant_id = _tenant_id)
    OR EXISTS (SELECT 1 FROM public.user_roles ur
                WHERE ur.user_id = auth.uid() AND ur.role = 'super_admin')
  ) THEN
    RAISE EXCEPTION 'Sem acesso ao tenant informado' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT t.status::text,
         t.trial_ends_at,
         EXISTS (
           SELECT 1 FROM public.tenant_modules tm
            WHERE tm.tenant_id = t.id
              AND tm.module_slug = 'juridico'
              AND tm.enabled = true
         )
    FROM public.tenants t
   WHERE t.id = _tenant_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.contrato_situacao_criacao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contrato_situacao_criacao(uuid) TO authenticated, service_role;

-- ---------- 3. Barreira no banco para QUALQUER INSERT em contratos -------
-- O servidor já verifica (criarContrato / obterBloqueioCriacaoContrato), mas o
-- wizard de locação e a renovação gravam direto pelo client. Esta trigger é a
-- barreira real: bloqueia somente INSERT — leitura e UPDATE seguem liberados.
CREATE OR REPLACE FUNCTION public.tg_bloqueia_criacao_contrato_sem_modulo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_trial_ends_at timestamptz;
  v_modulo boolean;
BEGIN
  SELECT t.status::text,
         t.trial_ends_at,
         EXISTS (
           SELECT 1 FROM public.tenant_modules tm
            WHERE tm.tenant_id = t.id
              AND tm.module_slug = 'juridico'
              AND tm.enabled = true
         )
    INTO v_status, v_trial_ends_at, v_modulo
    FROM public.tenants t
   WHERE t.id = NEW.tenant_id;

  IF v_status = 'trial' AND v_trial_ends_at IS NOT NULL AND v_trial_ends_at < now() THEN
    RAISE EXCEPTION 'Seu plano não inclui novos contratos. Faça upgrade para criar contratos.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT COALESCE(v_modulo, false) THEN
    RAISE EXCEPTION 'Seu plano não inclui novos contratos. Faça upgrade para criar contratos.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_bloqueia_criacao_contrato_sem_modulo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_bloqueia_criacao_contrato_sem_modulo ON public.contratos;
CREATE TRIGGER tg_bloqueia_criacao_contrato_sem_modulo
  BEFORE INSERT ON public.contratos
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_bloqueia_criacao_contrato_sem_modulo();
