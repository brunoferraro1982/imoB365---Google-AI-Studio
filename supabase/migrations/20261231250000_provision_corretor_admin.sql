-- Corretor autônomo recebe 'admin' além de 'broker' (é o único usuário do
-- próprio tenant). Imobiliária continua recebendo só 'admin'.
--
-- Contexto: o fix de 2026-07-28 (20260728280000) já havia adicionado o admin
-- ao corretor autônomo, mas a regressão em 2026-09-05 (20260905010000) não
-- chegou a ser aplicada no dev, e a definição vigente no dev (pg_get_functiondef)
-- só concede 'broker' a quem não é imobiliária. Esta migration parte da
-- definição VIGENTE (não do arquivo anterior) e muda apenas o bloco de
-- user_roles. Slug (20260826140000), trial de 30 dias e plano 'business' ficam
-- idênticos.
--
-- Seguro inserir os dois papéis: user_roles tem UNIQUE (user_id, tenant_id, role),
-- não UNIQUE (user_id, tenant_id).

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
