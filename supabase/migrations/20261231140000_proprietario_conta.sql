-- =============================================================================
-- Área /conta do proprietário PF: leitura de interações + perfil (sem telas).
--
-- Decisões do dono aplicadas aqui:
-- - O proprietário vê as interações dos PRÓPRIOS imóveis (visualizações, visitas
--   e interessados), com dados de contato MASCARADOS. Nunca CPF, nunca e-mail
--   completo, nunca dado de outro proprietário.
-- - Leads originados pela imob365 pertencem à operação da imob365: o proprietário
--   só vê o mínimo do interessado (primeiro nome, fim do telefone, data).
-- - Escrita do perfil (telefone e chave Pix) só por RPC SECURITY DEFINER. Nenhuma
--   policy de escrita para o browser.
--
-- Padrão das RPCs de cliente (public_meus_contratos, migração 20261228110000):
-- SECURITY DEFINER, search_path fixo, auth.uid(), e-mail confirmado, LIMIT 200,
-- REVOKE de PUBLIC e anon, GRANT a authenticated e service_role.
--
-- Não cria tabelas. Idempotente (CREATE OR REPLACE / REVOKE / GRANT repetíveis).
-- Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Helpers de mascaramento (puros, sem acesso a tabela)
-- -----------------------------------------------------------------------------

-- Primeiro nome apenas. Nunca devolve sobrenome.
CREATE OR REPLACE FUNCTION public.mascarar_primeiro_nome(p_nome text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT COALESCE(NULLIF(split_part(btrim(p_nome), ' ', 1), ''), 'Interessado');
$$;

-- Apenas os 2 últimos dígitos do telefone. Nunca devolve o número completo.
CREATE OR REPLACE FUNCTION public.mascarar_telefone_fim(p_telefone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
           WHEN p_telefone IS NULL THEN NULL
           WHEN length(regexp_replace(p_telefone, '\D', '', 'g')) < 2 THEN NULL
           ELSE '*****-**' || right(regexp_replace(p_telefone, '\D', '', 'g'), 2)
         END;
$$;

REVOKE ALL ON FUNCTION public.mascarar_primeiro_nome(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mascarar_telefone_fim(text) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2) public_minhas_interacoes_imoveis(): interações dos imóveis do proprietário
--    Devolve jsonb com três listas independentes (cada uma até 200 itens):
--      imoveis       -> imóveis do dono + visualizações/cliques WhatsApp (30 dias)
--      visitas       -> visitas agendadas nos imóveis do dono (contato mascarado)
--      interessados  -> leads dos imóveis do dono (contato mascarado)
--    Visualizações vêm de imovel_eventos (tipo 'view' / 'whatsapp_click'), que já
--    existe na base; por isso não são omitidas.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_minhas_interacoes_imoveis()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_imoveis jsonb := '[]'::jsonb;
  v_visitas jsonb := '[]'::jsonb;
  v_interessados jsonb := '[]'::jsonb;
BEGIN
  -- Mesmo critério de public_meus_contratos: sem sessão ou e-mail não confirmado, nada.
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('imoveis', v_imoveis, 'visitas', v_visitas, 'interessados', v_interessados);
  END IF;

  -- Imóveis do próprio dono (qualquer status de moderação) com métricas de 30 dias.
  SELECT COALESCE(jsonb_agg(x ORDER BY x.titulo), '[]'::jsonb) INTO v_imoveis
  FROM (
    SELECT
      i.id,
      i.titulo,
      i.slug,
      i.publicado,
      i.status::text AS status,
      i.moderacao_status,
      (SELECT count(*) FROM public.imovel_eventos e
         WHERE e.imovel_id = i.id AND e.tipo = 'view'
           AND e.created_at >= now() - interval '30 days') AS visualizacoes_30d,
      (SELECT count(*) FROM public.imovel_eventos e
         WHERE e.imovel_id = i.id AND e.tipo = 'whatsapp_click'
           AND e.created_at >= now() - interval '30 days') AS cliques_whatsapp_30d
    FROM public.imoveis i
    WHERE i.proprietario_user_id = v_uid
      AND i.origem = 'proprietario'
    LIMIT 200
  ) x;

  -- Visitas agendadas nos imóveis do dono. Sem e-mail; nome e telefone mascarados.
  SELECT COALESCE(jsonb_agg(x ORDER BY x.data_hora DESC), '[]'::jsonb) INTO v_visitas
  FROM (
    SELECT
      v.id,
      v.imovel_id,
      i.titulo AS imovel_titulo,
      v.data_hora,
      v.status::text AS status,
      public.mascarar_primeiro_nome(v.visitante_nome) AS visitante_nome,
      public.mascarar_telefone_fim(v.visitante_telefone) AS visitante_telefone
    FROM public.visitas v
    JOIN public.imoveis i ON i.id = v.imovel_id
    WHERE i.proprietario_user_id = v_uid
      AND i.origem = 'proprietario'
    ORDER BY v.data_hora DESC
    LIMIT 200
  ) x;

  -- Interessados (leads) nos imóveis do dono. Sem e-mail, sem mensagem, sem status
  -- interno de funil; nome e telefone mascarados.
  SELECT COALESCE(jsonb_agg(x ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_interessados
  FROM (
    SELECT
      l.id,
      l.imovel_id,
      i.titulo AS imovel_titulo,
      l.created_at,
      public.mascarar_primeiro_nome(l.nome) AS nome,
      public.mascarar_telefone_fim(l.telefone) AS telefone
    FROM public.leads l
    JOIN public.imoveis i ON i.id = l.imovel_id
    WHERE i.proprietario_user_id = v_uid
      AND i.origem = 'proprietario'
    ORDER BY l.created_at DESC
    LIMIT 200
  ) x;

  RETURN jsonb_build_object(
    'imoveis', v_imoveis,
    'visitas', v_visitas,
    'interessados', v_interessados
  );
END;
$$;

REVOKE ALL ON FUNCTION public.public_minhas_interacoes_imoveis() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.public_minhas_interacoes_imoveis() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3) proprietario_meu_perfil(): leitura do perfil PF do próprio usuário
--    Nunca devolve cpf_hash nem cpf_cifrado. Só informa que o CPF está cadastrado.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_meu_perfil()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.proprietarios_perfil%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_row FROM public.proprietarios_perfil p WHERE p.user_id = v_uid;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'cpf_cadastrado', true,
    'telefone', v_row.telefone,
    'chave_pix', v_row.chave_pix,
    'cadastrado_em', v_row.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.proprietario_meu_perfil() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proprietario_meu_perfil() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4) proprietario_atualizar_perfil(telefone, chave_pix): única escrita do perfil
--    CPF é somente leitura após o cadastro: a RPC não aceita CPF.
--    Campos aceitos: telefone (10 a 13 dígitos) e chave Pix (até 77 caracteres,
--    limite do Pix). Vazio vira NULL.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_atualizar_perfil(p_telefone text, p_chave_pix text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_telefone text;
  v_chave text;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Sessão inválida ou e-mail não confirmado' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.proprietarios_perfil WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'Perfil de proprietário não encontrado' USING ERRCODE = 'P0002';
  END IF;

  v_telefone := NULLIF(regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g'), '');
  IF v_telefone IS NOT NULL AND length(v_telefone) NOT BETWEEN 10 AND 13 THEN
    RAISE EXCEPTION 'Telefone inválido: informe DDD e número' USING ERRCODE = '22023';
  END IF;

  v_chave := NULLIF(btrim(COALESCE(p_chave_pix, '')), '');
  IF v_chave IS NOT NULL AND length(v_chave) > 77 THEN
    RAISE EXCEPTION 'Chave Pix muito longa (máximo 77 caracteres)' USING ERRCODE = '22001';
  END IF;

  UPDATE public.proprietarios_perfil
     SET telefone = v_telefone,
         chave_pix = v_chave
   WHERE user_id = v_uid;

  RETURN public.proprietario_meu_perfil();
END;
$$;

REVOKE ALL ON FUNCTION public.proprietario_atualizar_perfil(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proprietario_atualizar_perfil(text, text) TO authenticated, service_role;
