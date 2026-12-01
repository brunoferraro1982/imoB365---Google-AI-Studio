-- =============================================================================
-- Fase 2 do perfil PROPRIETÁRIO PF: publicação do anúncio.
--
-- RPCs (única porta de escrita do proprietário em imoveis):
--   proprietario_salvar_rascunho(p_imovel_id, p_dados)                -> uuid
--   proprietario_registrar_aceite_imovel(p_imovel_id)                 -> uuid (id da versão dos termos)
--   proprietario_enviar_para_analise(p_imovel_id, p_aceite_imovel_versao_id) -> jsonb
--   proprietario_pausar(p_imovel_id)                                  -> void
--
-- Trigger tg_proprietario_imovel_protegido: impede o dono, por UPDATE direto,
-- de mudar moderação/origem/tenant/dono ou publicar. As RPCs ligam
-- app.system_op só durante a própria transação.
--
-- A análise automática (Fase 3b) chamará proprietario_aplicar_moderacao (fora
-- desta migração). Aqui o envio só marca 'em_analise'; nada é aprovado.
--
-- Idempotente. Aplicação manual por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0) Helper: exige sessão, e-mail confirmado e perfil proprietário.
--    Sem EXECUTE para anon/authenticated: só é chamado pelas RPCs abaixo.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_uid_autorizado()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_ok boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessao invalida' USING ERRCODE = '28000';
  END IF;

  SELECT (u.email_confirmed_at IS NOT NULL AND p.tipo_usuario = 'proprietario')
    INTO v_ok
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
   WHERE u.id = v_uid;

  IF NOT COALESCE(v_ok, false) THEN
    RAISE EXCEPTION 'Acesso restrito a proprietario com e-mail confirmado' USING ERRCODE = '42501';
  END IF;

  RETURN v_uid;
END
$fn$;

REVOKE ALL ON FUNCTION public.proprietario_uid_autorizado() FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1) Validação dos campos do formulário.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._proprietario_validar_campos(p_dados jsonb)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $fn$
DECLARE
  v_campo text;
  v_num numeric;
BEGIN
  IF p_dados ? 'titulo' THEN
    IF NULLIF(btrim(p_dados->>'titulo'), '') IS NULL OR length(p_dados->>'titulo') > 120 THEN
      RAISE EXCEPTION 'Titulo obrigatorio (ate 120 caracteres)' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_dados ? 'descricao' AND length(coalesce(p_dados->>'descricao', '')) > 5000 THEN
    RAISE EXCEPTION 'Descricao muito longa (maximo 5000 caracteres)' USING ERRCODE = '22023';
  END IF;

  FOREACH v_campo IN ARRAY ARRAY['preco', 'condominio', 'iptu', 'area_total', 'area_util'] LOOP
    IF p_dados ? v_campo AND p_dados->>v_campo IS NOT NULL THEN
      v_num := (p_dados->>v_campo)::numeric;
      IF v_num < 0 OR v_num > 1000000000000 THEN
        RAISE EXCEPTION 'Valor invalido em %', v_campo USING ERRCODE = '22023';
      END IF;
    END IF;
  END LOOP;

  FOREACH v_campo IN ARRAY ARRAY['quartos', 'banheiros', 'vagas'] LOOP
    IF p_dados ? v_campo AND p_dados->>v_campo IS NOT NULL THEN
      v_num := (p_dados->>v_campo)::numeric;
      IF v_num < 0 OR v_num > 100 OR v_num <> trunc(v_num) THEN
        RAISE EXCEPTION 'Valor invalido em %', v_campo USING ERRCODE = '22023';
      END IF;
    END IF;
  END LOOP;

  IF p_dados ? 'cep' AND p_dados->>'cep' IS NOT NULL
     AND regexp_replace(p_dados->>'cep', '\D', '', 'g') !~ '^[0-9]{8}$' THEN
    RAISE EXCEPTION 'CEP invalido' USING ERRCODE = '22023';
  END IF;

  IF p_dados ? 'uf' AND p_dados->>'uf' IS NOT NULL AND upper(p_dados->>'uf') !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'UF invalida' USING ERRCODE = '22023';
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION public._proprietario_validar_campos(jsonb) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2) Trigger de colunas protegidas (BEFORE UPDATE em imoveis).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_proprietario_imovel_protegido()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  IF coalesce(current_setting('app.system_op', true), '') = 'true' THEN
    RETURN NEW;
  END IF;

  IF OLD.proprietario_user_id IS NOT NULL AND auth.uid() = OLD.proprietario_user_id THEN
    IF NEW.moderacao_status IS DISTINCT FROM OLD.moderacao_status
       OR NEW.moderacao_motivo IS DISTINCT FROM OLD.moderacao_motivo
       OR NEW.moderado_em IS DISTINCT FROM OLD.moderado_em
       OR NEW.origem IS DISTINCT FROM OLD.origem
       OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.proprietario_user_id IS DISTINCT FROM OLD.proprietario_user_id
       OR (NEW.publicado IS TRUE AND OLD.publicado IS DISTINCT FROM TRUE) THEN
      RAISE EXCEPTION 'Campo de moderacao ou publicacao nao pode ser alterado pelo proprietario'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS tg_proprietario_imovel_protegido ON public.imoveis;
CREATE TRIGGER tg_proprietario_imovel_protegido
  BEFORE UPDATE ON public.imoveis
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_proprietario_imovel_protegido();

-- -----------------------------------------------------------------------------
-- 3) proprietario_salvar_rascunho: cria ou atualiza o rascunho do próprio dono.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_salvar_rascunho(p_imovel_id uuid DEFAULT NULL, p_dados jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid uuid := public.proprietario_uid_autorizado();
  v_t0 uuid := public.tenant0_id();
  v_row public.imoveis%ROWTYPE;
  v_new public.imoveis%ROWTYPE;
  v_patch jsonb;
  v_sensivel boolean;
  v_mod text;
  v_pub boolean;
  v_status public.imovel_status;
  v_motivo text;
  v_slug text;
  v_id uuid;
BEGIN
  IF v_t0 IS NULL THEN
    RAISE EXCEPTION 'Tenant corporativo nao configurado';
  END IF;
  IF p_dados IS NULL OR jsonb_typeof(p_dados) <> 'object' THEN
    RAISE EXCEPTION 'Dados do anuncio invalidos' USING ERRCODE = '22023';
  END IF;

  PERFORM public._proprietario_validar_campos(p_dados);

  -- Lista fechada: chave do cliente -> coluna. Qualquer outra chave é ignorada.
  SELECT jsonb_object_agg(m.col, p_dados -> m.key)
    INTO v_patch
    FROM (VALUES
      ('titulo', 'titulo'), ('descricao', 'descricao'), ('tipo', 'tipo'),
      ('finalidade', 'finalidade'), ('preco', 'preco'),
      ('endereco', 'endereco_logradouro'), ('cep', 'endereco_cep'),
      ('bairro', 'endereco_bairro'), ('cidade', 'endereco_cidade'), ('uf', 'endereco_uf'),
      ('quartos', 'quartos'), ('banheiros', 'banheiros'), ('vagas', 'vagas'),
      ('area_util', 'area_util'), ('area_total', 'area_total'),
      ('condominio', 'condominio'), ('iptu', 'iptu')
    ) AS m(key, col)
   WHERE p_dados ? m.key;

  IF p_imovel_id IS NULL THEN
    -- Criação. O trigger tg_proprietario_limites aplica o teto de rascunhos.
    v_new := jsonb_populate_record(NULL::public.imoveis, coalesce(v_patch, '{}'::jsonb));
    IF NULLIF(btrim(v_new.titulo), '') IS NULL THEN
      RAISE EXCEPTION 'Titulo obrigatorio (ate 120 caracteres)' USING ERRCODE = '22023';
    END IF;

    v_slug := coalesce(NULLIF(btrim(regexp_replace(
                lower(translate(v_new.titulo,
                  'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')),
                '[^a-z0-9]+', '-', 'g'), '-'), ''), 'anuncio');
    v_slug := left(v_slug, 60) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

    INSERT INTO public.imoveis (
      tenant_id, slug, titulo, descricao, finalidade, tipo, status, preco,
      condominio, iptu, area_total, area_util, quartos, banheiros, vagas,
      endereco_cep, endereco_logradouro, endereco_bairro, endereco_cidade, endereco_uf,
      publicado, origem, proprietario_user_id, moderacao_status
    ) VALUES (
      v_t0, v_slug, btrim(v_new.titulo), v_new.descricao,
      coalesce(v_new.finalidade, 'venda'), coalesce(v_new.tipo, 'apartamento'),
      'rascunho', coalesce(v_new.preco, 0),
      v_new.condominio, v_new.iptu, v_new.area_total, v_new.area_util,
      v_new.quartos, v_new.banheiros, v_new.vagas,
      regexp_replace(v_new.endereco_cep, '\D', '', 'g'), v_new.endereco_logradouro,
      v_new.endereco_bairro, v_new.endereco_cidade, upper(v_new.endereco_uf),
      false, 'proprietario', v_uid, 'rascunho'
    )
    RETURNING id INTO v_id;

    RETURN v_id;
  END IF;

  -- Edição do rascunho (ou de anúncio já analisado/aprovado/rejeitado).
  SELECT * INTO v_row FROM public.imoveis WHERE id = p_imovel_id FOR UPDATE;
  IF NOT FOUND
     OR v_row.origem <> 'proprietario'
     OR v_row.proprietario_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Imovel nao encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.moderacao_status = 'em_analise' THEN
    RAISE EXCEPTION 'Anuncio em analise nao pode ser editado. Aguarde o resultado.' USING ERRCODE = 'P0001';
  END IF;

  v_new := jsonb_populate_record(v_row, coalesce(v_patch, '{}'::jsonb));

  v_sensivel := ROW(v_new.preco, v_new.endereco_logradouro, v_new.endereco_cep,
                    v_new.endereco_bairro, v_new.endereco_cidade, v_new.endereco_uf,
                    v_new.tipo, v_new.finalidade)
                IS DISTINCT FROM
                ROW(v_row.preco, v_row.endereco_logradouro, v_row.endereco_cep,
                    v_row.endereco_bairro, v_row.endereco_cidade, v_row.endereco_uf,
                    v_row.tipo, v_row.finalidade);

  -- Estado resultante: mudança sensível em anúncio aprovado, ou qualquer edição de
  -- um rejeitado, volta para rascunho (publicado=false) e precisa passar de novo na análise.
  v_mod := v_row.moderacao_status;
  v_pub := v_row.publicado;
  v_status := v_row.status;
  v_motivo := v_row.moderacao_motivo;

  IF (v_row.moderacao_status = 'aprovado' AND v_sensivel)
     OR v_row.moderacao_status = 'rejeitado' THEN
    v_mod := 'rascunho';
    v_pub := false;
    v_status := 'rascunho';
    v_motivo := NULL;
  END IF;

  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.imoveis SET
    titulo = btrim(v_new.titulo),
    descricao = v_new.descricao,
    tipo = v_new.tipo,
    finalidade = v_new.finalidade,
    preco = v_new.preco,
    endereco_logradouro = v_new.endereco_logradouro,
    endereco_cep = regexp_replace(v_new.endereco_cep, '\D', '', 'g'),
    endereco_bairro = v_new.endereco_bairro,
    endereco_cidade = v_new.endereco_cidade,
    endereco_uf = upper(v_new.endereco_uf),
    quartos = v_new.quartos,
    banheiros = v_new.banheiros,
    vagas = v_new.vagas,
    area_util = v_new.area_util,
    area_total = v_new.area_total,
    condominio = v_new.condominio,
    iptu = v_new.iptu,
    moderacao_status = v_mod,
    publicado = v_pub,
    status = v_status,
    moderacao_motivo = v_motivo
  WHERE id = p_imovel_id;
  PERFORM set_config('app.system_op', '', true);

  RETURN p_imovel_id;
END
$fn$;

-- -----------------------------------------------------------------------------
-- 4) proprietario_registrar_aceite_imovel: registra o aceite da versão vigente dos
--    termos do imóvel. IP e user agent vêm dos headers da requisição (não do corpo).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_registrar_aceite_imovel(p_imovel_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid uuid := public.proprietario_uid_autorizado();
  v_row public.imoveis%ROWTYPE;
  v_tv_id uuid;
  v_tv_hash text;
  v_headers jsonb;
  v_ip inet;
  v_ua text;
BEGIN
  SELECT * INTO v_row FROM public.imoveis WHERE id = p_imovel_id;
  IF NOT FOUND
     OR v_row.origem <> 'proprietario'
     OR v_row.proprietario_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Imovel nao encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.moderacao_status <> 'rascunho' THEN
    RAISE EXCEPTION 'Aceite so pode ser registrado para rascunho' USING ERRCODE = 'P0001';
  END IF;

  SELECT tv.id, tv.hash_texto INTO v_tv_id, v_tv_hash
    FROM public.termos_versoes tv
   WHERE tv.tipo = 'imovel' AND tv.vigente_desde <= now()
   ORDER BY tv.versao DESC
   LIMIT 1;
  IF v_tv_id IS NULL THEN
    RAISE EXCEPTION 'Nenhuma versao vigente dos termos do imovel' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    v_headers := coalesce(NULLIF(current_setting('request.headers', true), ''), '{}')::jsonb;
  EXCEPTION WHEN others THEN
    v_headers := '{}'::jsonb;
  END;

  BEGIN
    v_ip := NULLIF(btrim(split_part(
              coalesce(v_headers->>'x-forwarded-for', v_headers->>'x-real-ip', ''), ',', 1)), '')::inet;
  EXCEPTION WHEN others THEN
    v_ip := NULL;
  END;
  v_ua := left(v_headers->>'user-agent', 500);

  INSERT INTO public.aceites_termos (user_id, imovel_id, termo_versao_id, ip, user_agent, hash)
  VALUES (v_uid, p_imovel_id, v_tv_id, v_ip, v_ua, v_tv_hash);

  RETURN v_tv_id;
END
$fn$;

-- -----------------------------------------------------------------------------
-- 5) proprietario_enviar_para_analise: rascunho -> em_analise (publicado=false).
--    Congela as condições comerciais vigentes. Nunca aprova: isso é da Fase 3b.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_enviar_para_analise(
  p_imovel_id uuid,
  p_aceite_imovel_versao_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid uuid := public.proprietario_uid_autorizado();
  v_row public.imoveis%ROWTYPE;
  v_cfg public.proprietario_config%ROWTYPE;
  v_ok boolean;
  v_count int;
BEGIN
  SELECT * INTO v_row FROM public.imoveis WHERE id = p_imovel_id FOR UPDATE;
  IF NOT FOUND
     OR v_row.origem <> 'proprietario'
     OR v_row.proprietario_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Imovel nao encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.moderacao_status IS DISTINCT FROM 'rascunho' THEN
    RAISE EXCEPTION 'Somente rascunho pode ser enviado para analise (situacao atual: %)',
      coalesce(v_row.moderacao_status, '-') USING ERRCODE = 'P0001';
  END IF;

  -- (b) cadastro obrigatório (CPF)
  SELECT EXISTS (
    SELECT 1 FROM public.proprietarios_perfil pp
     WHERE pp.user_id = v_uid
       AND NULLIF(pp.cpf_hash, '') IS NOT NULL
       AND NULLIF(pp.cpf_cifrado, '') IS NOT NULL
  ) INTO v_ok;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'Complete seu cadastro de proprietario (CPF) antes de enviar o anuncio'
      USING ERRCODE = 'P0001';
  END IF;

  -- (c) aceite dos termos do imóvel para este imóvel, na versão informada
  SELECT EXISTS (
    SELECT 1
      FROM public.aceites_termos a
      JOIN public.termos_versoes tv ON tv.id = a.termo_versao_id
     WHERE a.user_id = v_uid
       AND a.imovel_id = p_imovel_id
       AND a.termo_versao_id = p_aceite_imovel_versao_id
       AND tv.tipo = 'imovel'
  ) INTO v_ok;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'Aceite dos termos do imovel nao encontrado. Confirme o aceite e tente novamente.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Teto de anúncios em análise/aprovados. O trigger tg_proprietario_limites só conta
  -- publicados; aqui contam também os que aguardam análise (publicado=false).
  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text));
  SELECT * INTO v_cfg FROM public.proprietario_config WHERE id;
  SELECT count(*) INTO v_count
    FROM public.imoveis
   WHERE origem = 'proprietario'
     AND proprietario_user_id = v_uid
     AND id <> p_imovel_id
     AND moderacao_status IN ('em_analise', 'aprovado')
     AND status = 'ativo';
  IF v_count >= coalesce(v_cfg.limite_imoveis, 2) THEN
    RAISE EXCEPTION 'Limite de imoveis em analise ou publicados atingido (% de %)',
      v_count, coalesce(v_cfg.limite_imoveis, 2) USING ERRCODE = 'PR001';
  END IF;

  -- Condições comerciais congeladas no envio.
  INSERT INTO public.condicoes_comerciais_imovel
    (imovel_id, pct_primeiro_aluguel, pct_admin_aluguel, pct_venda, congelado_em)
  VALUES
    (p_imovel_id, v_cfg.pct_primeiro_aluguel, v_cfg.pct_admin_aluguel, v_cfg.pct_venda, now())
  ON CONFLICT (imovel_id) DO UPDATE SET
    pct_primeiro_aluguel = EXCLUDED.pct_primeiro_aluguel,
    pct_admin_aluguel = EXCLUDED.pct_admin_aluguel,
    pct_venda = EXCLUDED.pct_venda,
    congelado_em = EXCLUDED.congelado_em;

  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.imoveis
     SET moderacao_status = 'em_analise',
         moderacao_motivo = NULL,
         publicado = false,
         status = 'ativo'
   WHERE id = p_imovel_id;
  PERFORM set_config('app.system_op', '', true);

  RETURN jsonb_build_object('id', p_imovel_id, 'moderacao_status', 'em_analise', 'publicado', false);
END
$fn$;

-- -----------------------------------------------------------------------------
-- 6) proprietario_pausar: o dono despublica. Nada é apagado.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_pausar(p_imovel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid uuid := public.proprietario_uid_autorizado();
  v_row public.imoveis%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.imoveis WHERE id = p_imovel_id FOR UPDATE;
  IF NOT FOUND
     OR v_row.origem <> 'proprietario'
     OR v_row.proprietario_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Imovel nao encontrado' USING ERRCODE = 'P0002';
  END IF;

  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.imoveis SET publicado = false, status = 'inativo' WHERE id = p_imovel_id;
  PERFORM set_config('app.system_op', '', true);
END
$fn$;

-- -----------------------------------------------------------------------------
-- 7) Grants explícitos (RPCs só para usuário logado e service_role; nunca anon).
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.proprietario_salvar_rascunho(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.proprietario_registrar_aceite_imovel(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.proprietario_enviar_para_analise(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.proprietario_pausar(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.proprietario_salvar_rascunho(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.proprietario_registrar_aceite_imovel(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.proprietario_enviar_para_analise(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.proprietario_pausar(uuid) TO authenticated, service_role;
