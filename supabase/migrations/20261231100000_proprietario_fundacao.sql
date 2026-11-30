-- =============================================================================
-- Fase 1 do perfil PROPRIETÁRIO PF: fundação de dados (sem telas).
--
-- Imóveis de proprietário ficam no Tenant 0 (imob365) com origem='proprietario'
-- e proprietario_user_id = dono. NÃO há policy de INSERT/UPDATE/DELETE para o
-- proprietário em imoveis: toda escrita virá por RPCs SECURITY DEFINER nas
-- próximas fases.
--
-- Idempotente: pode ser reaplicada sem erro.
-- Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) imoveis: origem, dono e estado de moderação
-- -----------------------------------------------------------------------------
ALTER TABLE public.imoveis
  ADD COLUMN IF NOT EXISTS proprietario_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'tenant',
  ADD COLUMN IF NOT EXISTS moderacao_status text,
  ADD COLUMN IF NOT EXISTS moderacao_motivo text,
  ADD COLUMN IF NOT EXISTS moderado_em timestamptz;

ALTER TABLE public.imoveis DROP CONSTRAINT IF EXISTS imoveis_origem_check;
ALTER TABLE public.imoveis ADD CONSTRAINT imoveis_origem_check
  CHECK (origem IN ('tenant', 'proprietario'));

ALTER TABLE public.imoveis DROP CONSTRAINT IF EXISTS imoveis_moderacao_status_check;
ALTER TABLE public.imoveis ADD CONSTRAINT imoveis_moderacao_status_check
  CHECK (moderacao_status IS NULL
         OR moderacao_status IN ('rascunho', 'em_analise', 'aprovado', 'rejeitado', 'pausado'));

-- Consistência: imóvel de tenant não tem moderação; imóvel de proprietário sempre tem dono e moderação.
ALTER TABLE public.imoveis DROP CONSTRAINT IF EXISTS imoveis_origem_consistencia_check;
ALTER TABLE public.imoveis ADD CONSTRAINT imoveis_origem_consistencia_check
  CHECK (
    (origem = 'tenant' AND moderacao_status IS NULL)
    OR (origem = 'proprietario' AND proprietario_user_id IS NOT NULL AND moderacao_status IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS imoveis_proprietario_user_id_idx
  ON public.imoveis (proprietario_user_id);
CREATE INDEX IF NOT EXISTS imoveis_origem_moderacao_status_idx
  ON public.imoveis (origem, moderacao_status);

-- Leitura pública: semântica atual preservada + imóvel de proprietário só aparece após aprovação.
DROP POLICY IF EXISTS imoveis_public_read ON public.imoveis;
CREATE POLICY imoveis_public_read ON public.imoveis
  FOR SELECT TO anon, authenticated
  USING (
    publicado = true
    AND status = 'ativo'::imovel_status
    AND (origem <> 'proprietario' OR moderacao_status = 'aprovado')
  );

-- Dono lê os próprios imóveis em qualquer status (sem escrita direta).
DROP POLICY IF EXISTS imoveis_proprietario_owner_read ON public.imoveis;
CREATE POLICY imoveis_proprietario_owner_read ON public.imoveis
  FOR SELECT TO authenticated
  USING (proprietario_user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 2) profiles.tipo_usuario aceita 'proprietario' (NOT VALID: não revalida linhas antigas)
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_tipo_usuario_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_tipo_usuario_check
  CHECK (tipo_usuario IS NULL
         OR tipo_usuario IN ('super_admin', 'imobiliaria', 'corretor', 'cliente', 'proprietario'))
  NOT VALID;

-- Recriada a partir da definição vigente (20260625000011 + estado do dev).
-- Novidade: 'proprietario' não entra nem sai por UPDATE/INSERT de usuário comum.
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_cols()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  -- Bypass para operações de sistema (provision_trial_business, cron_expire_trials, RPCs de proprietário)
  IF coalesce(current_setting('app.system_op', true), '') = 'true' THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_super_admin_safe() THEN
    -- Criação já como proprietário só por sistema
    IF TG_OP = 'INSERT' AND NEW.tipo_usuario = 'proprietario' THEN
      RAISE EXCEPTION 'Alteracao de tipo de usuario para proprietario nao autorizada';
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF (NEW.aprovado IS DISTINCT FROM OLD.aprovado)
         OR (NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
         OR (NEW.pagamento_validado IS DISTINCT FROM OLD.pagamento_validado) THEN
        RAISE EXCEPTION 'Alteracao de coluna privilegiada do perfil nao autorizada';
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

-- -----------------------------------------------------------------------------
-- 3) proprietarios_perfil (dados PF do proprietário; escrita só por RPC futura)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proprietarios_perfil (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  cpf_hash text NOT NULL UNIQUE,
  cpf_cifrado text NOT NULL,
  telefone text,
  chave_pix text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.proprietarios_perfil ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS proprietarios_perfil_read ON public.proprietarios_perfil;
CREATE POLICY proprietarios_perfil_read ON public.proprietarios_perfil
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin_safe());

DROP TRIGGER IF EXISTS tg_proprietarios_perfil_updated_at ON public.proprietarios_perfil;
CREATE TRIGGER tg_proprietarios_perfil_updated_at
  BEFORE UPDATE ON public.proprietarios_perfil
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

GRANT SELECT ON public.proprietarios_perfil TO anon, authenticated;
GRANT ALL ON public.proprietarios_perfil TO service_role;

-- -----------------------------------------------------------------------------
-- 4) termos_versoes e aceites_termos (aceite imutável)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.termos_versoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('proprietario', 'imovel')),
  versao int NOT NULL,
  hash_texto text NOT NULL,
  vigente_desde timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, versao)
);

ALTER TABLE public.termos_versoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS termos_versoes_read ON public.termos_versoes;
CREATE POLICY termos_versoes_read ON public.termos_versoes
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS termos_versoes_super_admin_write ON public.termos_versoes;
CREATE POLICY termos_versoes_super_admin_write ON public.termos_versoes
  FOR ALL TO authenticated
  USING (public.is_super_admin_safe())
  WITH CHECK (public.is_super_admin_safe());

GRANT SELECT ON public.termos_versoes TO anon, authenticated;
GRANT ALL ON public.termos_versoes TO service_role;

CREATE TABLE IF NOT EXISTS public.aceites_termos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  imovel_id uuid REFERENCES public.imoveis(id),
  termo_versao_id uuid NOT NULL REFERENCES public.termos_versoes(id),
  aceito_em timestamptz NOT NULL DEFAULT now(),
  ip inet,
  user_agent text,
  hash text
);

ALTER TABLE public.aceites_termos ENABLE ROW LEVEL SECURITY;

-- Sem policy de INSERT/UPDATE/DELETE para usuários: o aceite entra só por RPC SECURITY DEFINER.
DROP POLICY IF EXISTS aceites_termos_read ON public.aceites_termos;
CREATE POLICY aceites_termos_read ON public.aceites_termos
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin_safe());

-- Registro imutável: nenhum UPDATE, DELETE ou TRUNCATE, nem pelo service_role.
CREATE OR REPLACE FUNCTION public.tg_aceites_termos_imutavel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'aceites_termos e imutavel: registro de aceite nao pode ser alterado nem apagado'
    USING ERRCODE = 'insufficient_privilege';
END;
$function$;

DROP TRIGGER IF EXISTS aceites_termos_no_update ON public.aceites_termos;
CREATE TRIGGER aceites_termos_no_update
  BEFORE UPDATE ON public.aceites_termos
  FOR EACH ROW EXECUTE FUNCTION public.tg_aceites_termos_imutavel();

DROP TRIGGER IF EXISTS aceites_termos_no_delete ON public.aceites_termos;
CREATE TRIGGER aceites_termos_no_delete
  BEFORE DELETE ON public.aceites_termos
  FOR EACH ROW EXECUTE FUNCTION public.tg_aceites_termos_imutavel();

DROP TRIGGER IF EXISTS aceites_termos_no_truncate ON public.aceites_termos;
CREATE TRIGGER aceites_termos_no_truncate
  BEFORE TRUNCATE ON public.aceites_termos
  FOR EACH STATEMENT EXECUTE FUNCTION public.tg_aceites_termos_imutavel();

CREATE INDEX IF NOT EXISTS aceites_termos_user_id_idx ON public.aceites_termos (user_id);
CREATE INDEX IF NOT EXISTS aceites_termos_imovel_id_idx ON public.aceites_termos (imovel_id);

GRANT SELECT ON public.aceites_termos TO anon, authenticated;
GRANT ALL ON public.aceites_termos TO service_role;

-- -----------------------------------------------------------------------------
-- 5) proprietario_config (linha única com as regras comerciais e de moderação)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proprietario_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  limite_imoveis int NOT NULL DEFAULT 2 CHECK (limite_imoveis >= 0),
  pct_primeiro_aluguel numeric NOT NULL DEFAULT 100 CHECK (pct_primeiro_aluguel BETWEEN 0 AND 100),
  pct_admin_aluguel numeric NOT NULL DEFAULT 10 CHECK (pct_admin_aluguel BETWEEN 0 AND 100),
  pct_venda numeric NOT NULL DEFAULT 6 CHECK (pct_venda BETWEEN 0 AND 100),
  divisao_corretor_locacao_pct numeric NOT NULL DEFAULT 0 CHECK (divisao_corretor_locacao_pct BETWEEN 0 AND 100),
  divisao_corretor_venda_pct numeric NOT NULL DEFAULT 0 CHECK (divisao_corretor_venda_pct BETWEEN 0 AND 100),
  min_fotos int NOT NULL DEFAULT 3 CHECK (min_fotos >= 0),
  max_rascunhos int NOT NULL DEFAULT 5 CHECK (max_rascunhos >= 0),
  denuncias_para_pausar int NOT NULL DEFAULT 3 CHECK (denuncias_para_pausar >= 1)
);

INSERT INTO public.proprietario_config (id) VALUES (true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.proprietario_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS proprietario_config_read ON public.proprietario_config;
CREATE POLICY proprietario_config_read ON public.proprietario_config
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS proprietario_config_super_admin_write ON public.proprietario_config;
CREATE POLICY proprietario_config_super_admin_write ON public.proprietario_config
  FOR ALL TO authenticated
  USING (public.is_super_admin_safe())
  WITH CHECK (public.is_super_admin_safe());

GRANT SELECT ON public.proprietario_config TO anon, authenticated;
GRANT ALL ON public.proprietario_config TO service_role;

-- -----------------------------------------------------------------------------
-- 6) condicoes_comerciais_imovel (percentuais congelados no aceite)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.condicoes_comerciais_imovel (
  imovel_id uuid PRIMARY KEY REFERENCES public.imoveis(id) ON DELETE CASCADE,
  pct_primeiro_aluguel numeric,
  pct_admin_aluguel numeric,
  pct_venda numeric,
  congelado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.condicoes_comerciais_imovel ENABLE ROW LEVEL SECURITY;

-- Dono e membros do tenant do imóvel leem; sem escrita direta.
DROP POLICY IF EXISTS condicoes_comerciais_imovel_read ON public.condicoes_comerciais_imovel;
CREATE POLICY condicoes_comerciais_imovel_read ON public.condicoes_comerciais_imovel
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin_safe()
    OR EXISTS (
      SELECT 1 FROM public.imoveis i
      WHERE i.id = condicoes_comerciais_imovel.imovel_id
        AND (i.proprietario_user_id = auth.uid()
             OR public.is_member_of_tenant(auth.uid(), i.tenant_id))
    )
  );

GRANT SELECT ON public.condicoes_comerciais_imovel TO anon, authenticated;
GRANT ALL ON public.condicoes_comerciais_imovel TO service_role;

-- -----------------------------------------------------------------------------
-- 7) denuncias_imovel (lidas só pelo super_admin; entrada por RPC futura)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.denuncias_imovel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  imovel_id uuid NOT NULL REFERENCES public.imoveis(id) ON DELETE CASCADE,
  denunciante_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  motivo text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS denuncias_imovel_imovel_id_idx ON public.denuncias_imovel (imovel_id);

ALTER TABLE public.denuncias_imovel ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS denuncias_imovel_super_admin_read ON public.denuncias_imovel;
CREATE POLICY denuncias_imovel_super_admin_read ON public.denuncias_imovel
  FOR SELECT TO authenticated
  USING (public.is_super_admin_safe());

GRANT SELECT ON public.denuncias_imovel TO anon, authenticated;
GRANT ALL ON public.denuncias_imovel TO service_role;

-- -----------------------------------------------------------------------------
-- 8) Limite de publicados e de rascunhos do proprietário
-- -----------------------------------------------------------------------------
-- Trigger só para origem='proprietario' (WHEN). Lock por dono evita corrida entre requisições concorrentes.
CREATE OR REPLACE FUNCTION public.tg_proprietario_limites()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_limite int;
  v_max_rascunhos int;
  v_count int;
BEGIN
  -- (b) Teto de rascunhos: só na criação de rascunho
  IF TG_OP = 'INSERT' AND NEW.moderacao_status = 'rascunho' THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.proprietario_user_id::text));

    SELECT COALESCE((SELECT max_rascunhos FROM public.proprietario_config WHERE id), 5)
      INTO v_max_rascunhos;

    SELECT count(*) INTO v_count
      FROM public.imoveis
     WHERE origem = 'proprietario'
       AND proprietario_user_id = NEW.proprietario_user_id
       AND moderacao_status = 'rascunho';

    IF v_count >= v_max_rascunhos THEN
      RAISE EXCEPTION 'Limite de rascunhos do proprietario atingido (% de %)', v_count, v_max_rascunhos
        USING ERRCODE = 'PR002';
    END IF;
  END IF;

  -- (a) Teto de publicados: rascunho não conta, só publicado de fato
  IF NEW.publicado = true
     AND NEW.status = 'ativo'::imovel_status
     AND NEW.moderacao_status IN ('em_analise', 'aprovado') THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.proprietario_user_id::text));

    SELECT COALESCE((SELECT limite_imoveis FROM public.proprietario_config WHERE id), 2)
      INTO v_limite;

    SELECT count(*) INTO v_count
      FROM public.imoveis
     WHERE origem = 'proprietario'
       AND proprietario_user_id = NEW.proprietario_user_id
       AND id <> NEW.id
       AND publicado = true
       AND status = 'ativo'::imovel_status
       AND moderacao_status IN ('em_analise', 'aprovado');

    IF v_count >= v_limite THEN
      RAISE EXCEPTION 'Limite de imoveis publicados do proprietario atingido (% de %)', v_count, v_limite
        USING ERRCODE = 'PR001';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tg_proprietario_limites ON public.imoveis;
CREATE TRIGGER tg_proprietario_limites
  BEFORE INSERT OR UPDATE ON public.imoveis
  FOR EACH ROW
  WHEN (NEW.origem = 'proprietario')
  EXECUTE FUNCTION public.tg_proprietario_limites();

-- enforce_plan_limit recriada a partir da definição vigente; única mudança: isenção de origem='proprietario'
-- (o teto do proprietário é tg_proprietario_limites, não o limite do plano do Tenant 0).
CREATE OR REPLACE FUNCTION public.enforce_plan_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_plano text;
  v_limit int;
  v_count int;
  v_key text := TG_ARGV[0];
begin
  if public.is_super_admin_safe() then
    return new;
  end if;
  if new.tenant_id is null then
    return new;
  end if;

  -- Imóvel de proprietário PF tem teto próprio (tg_proprietario_limites), isento do plano do tenant
  if TG_TABLE_NAME = 'imoveis' and (to_jsonb(new) ->> 'origem') = 'proprietario' then
    return new;
  end if;

  select t.plano_slug into v_plano from public.tenants t where t.id = new.tenant_id;
  select (p.limites ->> v_key)::int into v_limit from public.plans p where p.slug = v_plano;

  -- sem limite definido ou ilimitado => libera
  if v_limit is null or v_limit < 0 then
    return new;
  end if;

  execute format('select count(*) from public.%I where tenant_id = $1', TG_TABLE_NAME)
    into v_count using new.tenant_id;

  if v_count >= v_limit then
    raise exception 'Limite do plano atingido (%: % de %). Faça upgrade do plano para adicionar mais.',
      v_key, v_count, v_limit
      using errcode = 'check_violation';
  end if;

  return new;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 9) tenant0_id(): id do Tenant 0 (imob365), resolvido por slug
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tenant0_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT t.id FROM public.tenants t WHERE t.slug = 'imob365' LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.tenant0_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenant0_id() TO authenticated, service_role;
