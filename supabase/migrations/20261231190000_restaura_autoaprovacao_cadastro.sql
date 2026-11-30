-- =============================================================================
-- Restaura a auto-aprovação do cadastro de cliente (plano gratuito) em
-- protect_profile_privileged_cols, removida por engano em 20261231100000
-- (recriada a partir de 20260625000011, que não tinha o bloco de 20260625000010).
--
-- Efeito do bug em dev/produção: perfil novo de cliente nasce aprovado=false,
-- registerAsClient (service role) era bloqueado pelo trigger e o callback
-- mandava o usuário para /pending-approval.
--
-- Regras desta versão:
--  1. Bypass de sistema (app.system_op) preservado: provision_trial_business,
--     cron_expire_trials e become_proprietario continuam funcionando.
--  2. Auto-aprovação SOMENTE para tipo 'cliente' com plano gratuito, e só no
--     INSERT ou na transição para 'cliente' (cadastro). Corretor e imobiliária
--     deixam de ser auto-aprovados pelo trigger (a aprovação profissional segue
--     com o super_admin; o trial via RPC continua usando app.system_op).
--  3. aprovado=true por usuário comum só é aceito para cliente, e só quando
--     vem da auto-aprovação do trigger ou de service role (registerAsClient).
--     UPDATE direto de aprovado por usuário comum é bloqueado.
--  4. Quem sai de 'cliente' para outro tipo por usuário comum não herda a
--     aprovação (evita cliente aprovado virar corretor aprovado sem o super_admin).
--  5. Checks de proprietário mantidos: não entrar/sair de 'proprietario' por
--     UPDATE/INSERT de usuário comum. tenant_id e pagamento_validado continuam
--     protegidos.
--
-- Idempotente: CREATE OR REPLACE da função. O trigger tg_protect_profile_cols
-- já existe e não é recriado.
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

  -- Chamador service role (ex.: registerAsClient via supabaseAdmin). Como o trigger
  -- é SECURITY DEFINER, o current_user não serve; usa-se o claim do JWT do PostgREST.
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
