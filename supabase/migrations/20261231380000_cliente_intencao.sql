-- =============================================================================
-- Intenção do cliente: comprar, alugar ou ambos.
--
-- 1) profiles.intencao_cliente: preferência declarada pelo próprio cliente
--    (nullable; NULL = não respondeu, tratado como "ambos" pela aplicação).
--    NÃO é coluna privilegiada: não é aprovado, tenant_id, pagamento nem tipo.
--    Por isso não entra em protect_profile_privileged_cols. A escrita continua
--    pela policy profiles_self_update (id = auth.uid()), sem mudança de RLS.
--
-- 2) leads.finalidade_interesse: finalidade derivada da intenção no momento
--    em que o lead é criado por um cliente logado.
--      comprar -> 'venda' | alugar -> 'locacao' | ambos -> 'ambas'
--    A derivação é feita por trigger BEFORE INSERT (e não no client), para
--    cobrir todos os caminhos de criação (RPCs públicas, formulários, etc.).
--    Sem usuário autenticado (anon, cron, service role) a coluna fica NULL.
--
-- Idempotente. Aplicação: manual, por ambiente (nunca automática).
-- =============================================================================

-- 1) profiles.intencao_cliente -----------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS intencao_cliente text;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_intencao_cliente_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_intencao_cliente_check
  CHECK (intencao_cliente IS NULL OR intencao_cliente IN ('comprar', 'alugar', 'ambos'));

COMMENT ON COLUMN public.profiles.intencao_cliente IS
  'Preferência do cliente: comprar | alugar | ambos. NULL = não informada (tratada como ambos).';

-- 2) leads.finalidade_interesse ----------------------------------------------
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS finalidade_interesse text;

ALTER TABLE public.leads
  DROP CONSTRAINT IF EXISTS leads_finalidade_interesse_check;

ALTER TABLE public.leads
  ADD CONSTRAINT leads_finalidade_interesse_check
  CHECK (finalidade_interesse IS NULL OR finalidade_interesse IN ('venda', 'locacao', 'ambas'));

COMMENT ON COLUMN public.leads.finalidade_interesse IS
  'Finalidade derivada da intenção do cliente logado no momento da criação: venda | locacao | ambas. NULL quando não há cliente logado com intenção.';

-- 3) Trigger de derivação ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_leads_finalidade_da_intencao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_intencao text;
BEGIN
  -- Já informada explicitamente pelo chamador: respeita.
  IF NEW.finalidade_interesse IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Só quando há um cliente logado (JWT do PostgREST). Sem auth.uid() -> NULL.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.intencao_cliente INTO v_intencao
    FROM public.profiles p
   WHERE p.id = auth.uid()
     AND p.tipo_usuario = 'cliente';

  NEW.finalidade_interesse := CASE v_intencao
    WHEN 'comprar' THEN 'venda'
    WHEN 'alugar'  THEN 'locacao'
    WHEN 'ambos'   THEN 'ambas'
    ELSE NULL
  END;

  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.tg_leads_finalidade_da_intencao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_leads_finalidade_da_intencao ON public.leads;
CREATE TRIGGER trg_leads_finalidade_da_intencao
  BEFORE INSERT ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_leads_finalidade_da_intencao();
