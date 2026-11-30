-- =============================================================================
-- Endereço do anúncio do PROPRIETÁRIO PF: número e complemento.
--
-- Achado (homologação no dev, 2026-11-30): o formulário só enviava o logradouro
-- e a RPC nunca gravava endereco_numero/endereco_complemento. A moderação exige
-- o número ("Número obrigatório") e a checagem de duplicidade usa CEP + número +
-- complemento; sem isso nenhum anúncio do proprietário seria aprovado.
-- Base: definição VIGENTE no dev (pg_get_functiondef), somente acrescentando
-- numero/complemento ao mapeamento, ao INSERT, ao UPDATE e à detecção de mudança
-- sensível (endereço alterado volta para análise).
-- Idempotente. Aplicação manual por ambiente (nunca automática).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.proprietario_salvar_rascunho(p_imovel_id uuid DEFAULT NULL::uuid, p_dados jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      ('endereco', 'endereco_logradouro'), ('numero', 'endereco_numero'), ('complemento', 'endereco_complemento'), ('cep', 'endereco_cep'),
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
      endereco_cep, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_uf,
      publicado, origem, proprietario_user_id, moderacao_status
    ) VALUES (
      v_t0, v_slug, btrim(v_new.titulo), v_new.descricao,
      coalesce(v_new.finalidade, 'venda'), coalesce(v_new.tipo, 'apartamento'),
      'rascunho', coalesce(v_new.preco, 0),
      v_new.condominio, v_new.iptu, v_new.area_total, v_new.area_util,
      v_new.quartos, v_new.banheiros, v_new.vagas,
      regexp_replace(v_new.endereco_cep, '\D', '', 'g'), v_new.endereco_logradouro, v_new.endereco_numero, v_new.endereco_complemento,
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

  v_sensivel := ROW(v_new.preco, v_new.endereco_logradouro, v_new.endereco_numero, v_new.endereco_cep,
                    v_new.endereco_bairro, v_new.endereco_cidade, v_new.endereco_uf,
                    v_new.tipo, v_new.finalidade)
                IS DISTINCT FROM
                ROW(v_row.preco, v_row.endereco_logradouro, v_row.endereco_numero, v_row.endereco_cep,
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
    endereco_numero = v_new.endereco_numero,
    endereco_complemento = v_new.endereco_complemento,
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
$function$
