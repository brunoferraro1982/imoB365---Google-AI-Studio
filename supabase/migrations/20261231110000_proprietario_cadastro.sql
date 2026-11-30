-- =============================================================================
-- Fase 2 do perfil PROPRIETÁRIO PF: cadastro, aceite e CPF (RPCs).
--
-- Pré-requisito: 20261231100000_proprietario_fundacao.sql (tabelas, colunas,
-- protect_profile_privileged_cols, tenant0_id).
--
-- RPCs (SECURITY DEFINER, search_path fixo, auth.uid(), e-mail confirmado,
-- sem EXECUTE para anon/PUBLIC):
--   - become_proprietario()                       -> muda profiles.tipo_usuario
--   - registrar_aceite_termos(...)                -> insere aceite imutável
--   - cadastrar_cpf_proprietario(cpf, telefone)   -> cpf_hash (sal no vault)
--
-- CPF: cpf_cifrado fica NULL até existir chave de criptografia no projeto
-- (pendência registrada no CLAUDE.md). Por isso a coluna deixa de ser NOT NULL.
-- O sal do hash vem de vault.secrets (nome 'cpf_salt'); sem ele, a RPC falha
-- fechada. Cada ambiente precisa do seu sal antes de liberar o cadastro.
--
-- Idempotente: pode ser reaplicada sem erro.
-- Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0) CPF sem chave de criptografia ainda: cpf_cifrado pode ser NULL
-- -----------------------------------------------------------------------------
ALTER TABLE public.proprietarios_perfil ALTER COLUMN cpf_cifrado DROP NOT NULL;

-- -----------------------------------------------------------------------------
-- 1) Helpers
-- -----------------------------------------------------------------------------

-- Validação de dígitos verificadores do CPF (entrada já só com dígitos).
CREATE OR REPLACE FUNCTION public.cpf_dv_valido(p text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $function$
DECLARE
  s int := 0;
  r int;
  i int;
BEGIN
  IF p IS NULL OR p !~ '^[0-9]{11}$' OR p ~ '^(.)\1{10}$' THEN
    RETURN false;
  END IF;

  FOR i IN 1..9 LOOP
    s := s + substr(p, i, 1)::int * (11 - i);
  END LOOP;
  r := (s * 10) % 11;
  IF r = 10 THEN r := 0; END IF;
  IF r <> substr(p, 10, 1)::int THEN
    RETURN false;
  END IF;

  s := 0;
  FOR i IN 1..10 LOOP
    s := s + substr(p, i, 1)::int * (12 - i);
  END LOOP;
  r := (s * 10) % 11;
  IF r = 10 THEN r := 0; END IF;
  RETURN r = substr(p, 11, 1)::int;
END;
$function$;

-- Usuário autenticado com e-mail confirmado. Falha fechada caso contrário.
CREATE OR REPLACE FUNCTION public._proprietario_uid_confirmado()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_confirmado timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida. Entre novamente.' USING ERRCODE = '28000';
  END IF;

  SELECT u.email_confirmed_at INTO v_confirmado
    FROM auth.users u
   WHERE u.id = v_uid;

  IF v_confirmado IS NULL THEN
    RAISE EXCEPTION 'Confirme seu e-mail antes de continuar.' USING ERRCODE = '42501';
  END IF;

  RETURN v_uid;
END;
$function$;

-- Conta sem vínculo com tenant (imobiliária/corretor). Proprietário PF nunca tem tenant.
CREATE OR REPLACE FUNCTION public._proprietario_sem_tenant(p_uid uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_uid AND p.tenant_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_uid AND ur.tenant_id IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Esta conta já está vinculada a uma imobiliária ou corretor.'
      USING ERRCODE = 'check_violation';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.cpf_dv_valido(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cpf_dv_valido(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public._proprietario_uid_confirmado() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._proprietario_uid_confirmado() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public._proprietario_sem_tenant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._proprietario_sem_tenant(uuid) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2) Seed dos termos (versão 1). Textos provisórios de homologação, ver
--    src/lib/termosProprietario.ts. Hash = sha256 (UTF-8) do texto.
-- -----------------------------------------------------------------------------
INSERT INTO public.termos_versoes (tipo, versao, hash_texto)
VALUES
  ('proprietario', 1, 'a2d19d2f75bc013631c715fa9bcf63dc2781beaa0e6baed4229fe755728981bf'),
  ('imovel', 1, 'f76f36a03108ff8ec9742c86b449d61b44c96aa55e4965e6a9d425aef22c250e')
ON CONFLICT (tipo, versao) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3) registrar_aceite_termos: aceite imutável com hash do texto vigente
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_aceite_termos(
  p_tipo text,
  p_versao int,
  p_imovel_id uuid DEFAULT NULL,
  p_ip inet DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid;
  v_termo public.termos_versoes%ROWTYPE;
  v_existente uuid;
  v_id uuid;
BEGIN
  v_uid := public._proprietario_uid_confirmado();

  IF p_tipo NOT IN ('proprietario', 'imovel') THEN
    RAISE EXCEPTION 'Tipo de termo inválido.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_termo
    FROM public.termos_versoes t
   WHERE t.tipo = p_tipo AND t.versao = p_versao;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Versão de termos inexistente.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_tipo = 'imovel' THEN
    IF p_imovel_id IS NULL THEN
      RAISE EXCEPTION 'Aceite de imóvel exige o imóvel.' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.imoveis i
       WHERE i.id = p_imovel_id
         AND i.origem = 'proprietario'
         AND i.proprietario_user_id = v_uid
    ) THEN
      RAISE EXCEPTION 'Imóvel não encontrado para este usuário.' USING ERRCODE = '42501';
    END IF;
  ELSIF p_imovel_id IS NOT NULL THEN
    RAISE EXCEPTION 'Aceite de proprietário não recebe imóvel.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Idempotente: repetir o envio do mesmo aceite (ex.: retry após erro em
  -- etapa seguinte) devolve o registro original, sem duplicar.
  SELECT a.id INTO v_existente
    FROM public.aceites_termos a
   WHERE a.user_id = v_uid
     AND a.termo_versao_id = v_termo.id
     AND a.imovel_id IS NOT DISTINCT FROM p_imovel_id
   ORDER BY a.aceito_em
   LIMIT 1;

  IF v_existente IS NOT NULL THEN
    RETURN v_existente;
  END IF;

  INSERT INTO public.aceites_termos (user_id, imovel_id, termo_versao_id, ip, user_agent, hash)
  VALUES (v_uid, p_imovel_id, v_termo.id, p_ip, left(p_user_agent, 512), v_termo.hash_texto)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_aceite_termos(text, int, uuid, inet, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_aceite_termos(text, int, uuid, inet, text) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4) cadastrar_cpf_proprietario: valida DV, grava cpf_hash (sal do vault),
--    cpf_cifrado NULL (pendência de criptografia), CPF único entre contas.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cadastrar_cpf_proprietario(p_cpf text, p_telefone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid;
  v_cpf text;
  v_tel text;
  v_tipo text;
  v_salt text;
  v_hash text;
BEGIN
  v_uid := public._proprietario_uid_confirmado();
  PERFORM public._proprietario_sem_tenant(v_uid);

  v_cpf := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  IF NOT public.cpf_dv_valido(v_cpf) THEN
    RAISE EXCEPTION 'CPF inválido.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_tel := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  IF v_tel !~ '^[0-9]{10,11}$' THEN
    RAISE EXCEPTION 'Telefone inválido.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT p.tipo_usuario INTO v_tipo FROM public.profiles p WHERE p.id = v_uid;
  IF v_tipo IS NULL OR v_tipo NOT IN ('cliente', 'proprietario') THEN
    RAISE EXCEPTION 'Tipo de conta incompatível com o cadastro de proprietário.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT s.decrypted_secret INTO v_salt
    FROM vault.decrypted_secrets s
   WHERE s.name = 'cpf_salt'
   LIMIT 1;

  IF v_salt IS NULL OR v_salt = '' THEN
    RAISE EXCEPTION 'Configuração de segurança ausente (cpf_salt). Contate o suporte.'
      USING ERRCODE = 'configuration_limit_exceeded';
  END IF;

  v_hash := encode(extensions.digest(convert_to(v_cpf || v_salt, 'UTF8'), 'sha256'), 'hex');

  IF EXISTS (SELECT 1 FROM public.proprietarios_perfil pp WHERE pp.cpf_hash = v_hash AND pp.user_id <> v_uid) THEN
    RAISE EXCEPTION 'Este CPF já está cadastrado em outra conta.' USING ERRCODE = 'unique_violation';
  END IF;

  IF EXISTS (SELECT 1 FROM public.proprietarios_perfil pp WHERE pp.user_id = v_uid AND pp.cpf_hash <> v_hash) THEN
    RAISE EXCEPTION 'Esta conta já tem outro CPF cadastrado.' USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    INSERT INTO public.proprietarios_perfil (user_id, cpf_hash, cpf_cifrado, telefone)
    VALUES (v_uid, v_hash, NULL, v_tel)
    ON CONFLICT (user_id) DO UPDATE SET telefone = EXCLUDED.telefone;
  EXCEPTION WHEN unique_violation THEN
    -- Corrida: outra requisição gravou o mesmo CPF entre o EXISTS e o INSERT.
    RAISE EXCEPTION 'Este CPF já está cadastrado em outra conta.' USING ERRCODE = 'unique_violation';
  END;

  UPDATE public.profiles SET telefone = v_tel WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.cadastrar_cpf_proprietario(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cadastrar_cpf_proprietario(text, text) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5) become_proprietario: cliente com aceite dos termos vira proprietário.
--    Usa o bypass app.system_op de protect_profile_privileged_cols (Fase 1),
--    o único caminho legítimo para entrar em 'proprietario'.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.become_proprietario()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid;
  v_tipo text;
  v_tem_aceite boolean;
BEGIN
  v_uid := public._proprietario_uid_confirmado();
  PERFORM public._proprietario_sem_tenant(v_uid);

  SELECT p.tipo_usuario INTO v_tipo FROM public.profiles p WHERE p.id = v_uid;

  IF v_tipo = 'proprietario' THEN
    RETURN 'proprietario';
  END IF;

  IF v_tipo IS NOT NULL AND v_tipo <> 'cliente' THEN
    RAISE EXCEPTION 'Tipo de conta incompatível com o cadastro de proprietário.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.aceites_termos a
      JOIN public.termos_versoes t ON t.id = a.termo_versao_id
     WHERE a.user_id = v_uid
       AND t.tipo = 'proprietario'
  ) INTO v_tem_aceite;

  IF NOT v_tem_aceite THEN
    RAISE EXCEPTION 'Aceite os Termos do Proprietário antes de continuar.'
      USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('app.system_op', 'true', true);

  INSERT INTO public.profiles (id, tipo_usuario, aprovado)
  VALUES (v_uid, 'proprietario', true)
  ON CONFLICT (id) DO UPDATE SET tipo_usuario = 'proprietario';

  -- Desliga o bypass imediatamente: o GUC é de transação, não pode sobreviver
  -- à escrita nem ser reaproveitado por outra instrução na mesma transação.
  PERFORM set_config('app.system_op', '', true);

  RETURN 'proprietario';
END;
$function$;

REVOKE ALL ON FUNCTION public.become_proprietario() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.become_proprietario() TO authenticated, service_role;
