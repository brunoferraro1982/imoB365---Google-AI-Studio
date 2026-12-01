-- =============================================================================
-- tipo_usuario protegido + cadastro profissional sem tipo nos metadados.
--
-- Problema: um usuário comum conseguia trocar o próprio profiles.tipo_usuario
-- para 'corretor'/'imobiliaria' por UPDATE direto (protect_profile_privileged_cols
-- só protegia o tipo 'proprietario'). Além disso, o cadastro profissional gravava
-- tipo_usuario em raw_user_meta_data e handle_new_user copiava para o perfil, o
-- que fazia o /auth/callback mandar o corretor para /pending-approval, pulando o
-- onboarding (CRECI/CNPJ, trial Business e aprovação automática).
--
-- Regra após esta migração:
--   * tipo_usuario só muda por caminho de sistema:
--       1) app.system_op (RPCs SECURITY DEFINER: provision_trial_business,
--          become_proprietario, cron_expire_trials), ou
--       2) service role no servidor (completeOnboarding, registerAsClient),
--          que já é o caminho usado para aprovação/trial.
--   * usuário comum NÃO altera o próprio tipo por UPDATE direto.
--   * handle_new_user ignora tipo_usuario dos metadados (só o e-mail do super
--     admin recebe tipo, como já era).
--
-- Base: definição VIGENTE no dev (pg_get_functiondef), não a migração anterior.
-- Mantidos: auto-aprovação do cliente (20261231190000), checks de tenant_id,
-- pagamento_validado, aprovado e proprietário.
--
-- Idempotente (CREATE OR REPLACE). Aplicação: manual, por ambiente.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_cols()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_free_cliente boolean;
  v_auto boolean;
  v_service boolean;
  v_coerced boolean := false;
BEGIN
  -- 1) Bypass para operações de sistema (provision_trial_business, cron_expire_trials,
  --    become_proprietario). O GUC é de transação e é desligado pela própria RPC.
  IF coalesce(current_setting('app.system_op', true), '') = 'true' THEN
    RETURN NEW;
  END IF;

  -- 2) Auto-aprovação do cliente com plano gratuito (restaurada de 20260625000010,
  --    restrita a tipo 'cliente'). 'v_auto' indica que a aprovação veio do próprio
  --    trigger no cadastro (INSERT ou troca para 'cliente'), não de um UPDATE livre.
  v_free_cliente := NEW.tipo_usuario = 'cliente'
                    AND lower(coalesce(NEW.plano_pretendido, 'free')) IN ('free', 'gratis', 'grátis');
  v_auto := v_free_cliente
            AND (TG_OP = 'INSERT' OR NEW.tipo_usuario IS DISTINCT FROM OLD.tipo_usuario);

  IF v_auto THEN
    NEW.aprovado := true;
  END IF;

  -- Chamador service role (ex.: registerAsClient / completeOnboarding via supabaseAdmin).
  -- Como o trigger é SECURITY DEFINER, o current_user não serve; usa-se o claim do JWT do PostgREST.
  v_service := coalesce(
                 (nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'role',
                 coalesce(current_setting('request.jwt.claim.role', true), '')
               ) = 'service_role';

  -- 3) Checks para usuário comum (não super_admin).
  IF NOT public.is_super_admin_safe() THEN

    IF TG_OP = 'INSERT' THEN
      -- Criação já como proprietário só por sistema
      IF NEW.tipo_usuario = 'proprietario' THEN
        RAISE EXCEPTION 'Alteracao de tipo de usuario para proprietario nao autorizada';
      END IF;

      -- Criação já aprovada só para cliente, pelo cadastro permitido
      IF NEW.aprovado IS TRUE
         AND NOT (NEW.tipo_usuario = 'cliente' AND (v_auto OR v_service)) THEN
        RAISE EXCEPTION 'Alteracao de coluna privilegiada do perfil nao autorizada';
      END IF;
    END IF;

    IF TG_OP = 'UPDATE' THEN
      -- 4) Cliente que muda para outro tipo perde a aprovação herdada.
      --    A aprovação profissional volta a depender do fluxo próprio (RPC de
      --    trial com app.system_op ou super_admin).
      IF OLD.tipo_usuario = 'cliente'
         AND NEW.tipo_usuario IS DISTINCT FROM 'cliente' THEN
        NEW.aprovado := false;
        v_coerced := true;
      END IF;

      IF (NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
         OR (NEW.pagamento_validado IS DISTINCT FROM OLD.pagamento_validado) THEN
        RAISE EXCEPTION 'Alteracao de coluna privilegiada do perfil nao autorizada';
      END IF;

      -- aprovado: só muda por cadastro permitido (auto-aprovação do trigger ou service role)
      IF NEW.aprovado IS DISTINCT FROM OLD.aprovado AND NOT v_coerced THEN
        IF NOT (NEW.aprovado IS TRUE
                AND NEW.tipo_usuario = 'cliente'
                AND (v_auto OR v_service)) THEN
          RAISE EXCEPTION 'Alteracao de coluna privilegiada do perfil nao autorizada';
        END IF;
      END IF;

      -- 5) tipo_usuario (NOVO): qualquer troca de tipo por usuário comum sem bypass
      --    de sistema é bloqueada. Corretor/imobiliária só entram pelo onboarding
      --    (completeOnboarding, service role) e proprietário só por become_proprietario
      --    (app.system_op). Cliente que quer virar profissional passa pelo onboarding.
      IF NEW.tipo_usuario IS DISTINCT FROM OLD.tipo_usuario AND NOT v_service THEN
        RAISE EXCEPTION 'Alteracao de tipo de usuario nao autorizada';
      END IF;

      -- Entrar em 'proprietario' ou sair dele só por sistema/super_admin
      IF NEW.tipo_usuario IS DISTINCT FROM OLD.tipo_usuario
         AND (NEW.tipo_usuario = 'proprietario' OR OLD.tipo_usuario = 'proprietario') THEN
        RAISE EXCEPTION 'Alteracao de tipo de usuario para/de proprietario nao autorizada';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Cadastro: o tipo vem só do e-mail do super admin (bootstrap). Qualquer outro
-- usuário nasce sem tipo; o tipo é definido depois, pelo onboarding ou pelo
-- cadastro de cliente (registerAsClient), ambos pelo servidor.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Insert profile
  INSERT INTO public.profiles (
    id,
    nome,
    tipo_usuario,
    plano_pretendido,
    imobiliaria_nome,
    aprovado,
    pagamento_validado,
    pagamento_metodo
  )
  VALUES (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', new.email),
    case when new.email = 'imob365br@gmail.com' then 'imobiliaria' else NULL end,
    case when new.email = 'imob365br@gmail.com' then 'business' else new.raw_user_meta_data->>'plano_pretendido' end,
    new.raw_user_meta_data->>'imobiliaria_nome',
    case when new.email = 'imob365br@gmail.com' then true else false end,
    case when new.email = 'imob365br@gmail.com' then true else false end,
    new.raw_user_meta_data->>'pagamento_metodo'
  );

  -- Admin or Super Admin assignment
  IF new.email = 'imob365br@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role, tenant_id)
    VALUES (new.id, 'super_admin', NULL)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN new;
END; $function$;
