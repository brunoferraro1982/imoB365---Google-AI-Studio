-- provision_trial_business: restringe quem pode executar.
--
-- Antes: EXECUTE para anon e PUBLIC e nenhuma checagem de identidade. Qualquer
-- visitante anônimo podia chamar a RPC com um p_user_id arbitrário e provisionar
-- tenant/roles para terceiros.
--
-- Depois:
--   * anon e PUBLIC perdem EXECUTE (authenticated continua, para o próprio usuário);
--   * o corpo exige auth.uid() = p_user_id, ou o backend (service_role via PostgREST,
--     ou sessão direta de postgres/supabase_admin nas migrations e no SQL Editor).
--
-- O cadastro do app (completeOnboarding, src/lib/onboarding.functions.ts) chama a
-- RPC via supabaseAdmin (service_role), que continua permitido.
--
-- Corpo derivado da definição vigente em produção/dev (pg_get_functiondef) em
-- 20261231 — alterado apenas pelo bloco de autorização no topo.

CREATE OR REPLACE FUNCTION public.provision_trial_business(p_user_id uuid, p_nome text, p_tipo text, p_imob_nome text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant_id uuid;
  v_slug      text;
  v_plan_slug text := 'business';
BEGIN
  -- Autorização: o próprio usuário autenticado ou o backend (service_role / DBA).
  IF NOT (auth.uid() IS NOT NULL AND auth.uid() = p_user_id)
     AND coalesce(auth.role(), '') <> 'service_role'
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Não autorizado a provisionar este usuário' USING ERRCODE = '42501';
  END IF;

  v_slug := regexp_replace(
    lower(translate(p_nome, 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiioooooouuuucn')),
    '[^a-z0-9]+', '-', 'g'
  );
  v_slug := trim(both '-' from v_slug);
  IF v_slug = '' THEN
    v_slug := 'tenant-' || substr(gen_random_uuid()::text, 1, 8);
  END IF;
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = v_slug) THEN
    v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 6);
  END IF;

  INSERT INTO public.tenants (nome, slug, plano_slug, status, trial_ends_at, tipo_tenant)
  VALUES (
    coalesce(p_imob_nome, p_nome),
    v_slug,
    v_plan_slug,
    'trial',
    now() + interval '30 days',
    p_tipo
  )
  RETURNING id INTO v_tenant_id;

  PERFORM set_config('app.system_op', 'true', true);

  UPDATE public.profiles
  SET tenant_id = v_tenant_id,
      aprovado = true
  WHERE id = p_user_id;

  PERFORM set_config('app.system_op', '', true);

  -- Imobiliária: só 'admin' (comportamento original).
  -- Corretor autônomo: 'broker' + 'admin' (único usuário do próprio tenant).
  IF p_tipo = 'imobiliaria' THEN
    INSERT INTO public.user_roles (user_id, tenant_id, role)
    VALUES (p_user_id, v_tenant_id, 'admin'::app_role)
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.user_roles (user_id, tenant_id, role)
    VALUES (p_user_id, v_tenant_id, 'broker'::app_role)
    ON CONFLICT DO NOTHING;
    INSERT INTO public.user_roles (user_id, tenant_id, role)
    VALUES (p_user_id, v_tenant_id, 'admin'::app_role)
    ON CONFLICT DO NOTHING;
  END IF;

  IF p_tipo = 'corretor' THEN
    INSERT INTO public.corretores (tenant_id, user_id, nome, email, slug, ativo, publico)
    SELECT v_tenant_id, p_user_id, p_nome,
           coalesce(au.email, v_slug || '@trial.imob365.com.br'),
           v_slug, true, true
    FROM auth.users au WHERE au.id = p_user_id
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'tenant_id', v_tenant_id,
    'trial_ends_at', (now() + interval '30 days')::text,
    'plan', v_plan_slug
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.provision_trial_business(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provision_trial_business(uuid, text, text, text) TO authenticated, service_role;
