-- =============================================================================
-- Pipeline automático de moderação do anúncio do PROPRIETÁRIO PF (fase 3).
--
-- - Faixas de preço configuráveis em proprietario_config (não hardcoded).
-- - RPC proprietario_aplicar_moderacao: aplica o veredito (aprovado/rejeitado)
--   SOMENTE a partir de 'em_analise'. Executável só por service_role (o servidor
--   chama com a service key; super_admin age pela server function, que checa has_role).
-- - RPC proprietario_denunciar_imovel: denúncia por usuário autenticado, uma por
--   usuário e imóvel; ao atingir proprietario_config.denuncias_para_pausar, pausa.
--
-- Idempotente: pode ser reaplicada sem erro.
-- Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Faixas de preço plausível (configuráveis)
--    Formato: { "<finalidade>": { "default": {min,max}, "<tipo>": {default?, "<cidade>/<uf>"?: {min,max}} } }
--    Chave de cidade normalizada: minúsculas, sem acento, ex.: "santos/sp".
-- -----------------------------------------------------------------------------
ALTER TABLE public.proprietario_config
  ADD COLUMN IF NOT EXISTS faixas_preco jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.proprietario_config
   SET faixas_preco = '{
     "venda":   {"default": {"min": 50000, "max": 200000000}},
     "aluguel": {"default": {"min": 300,   "max": 100000}}
   }'::jsonb
 WHERE id = true
   AND faixas_preco = '{}'::jsonb;

-- -----------------------------------------------------------------------------
-- 2) Índices
-- -----------------------------------------------------------------------------
-- Uma denúncia por usuário e imóvel (base da regra "sem repetir denúncia").
CREATE UNIQUE INDEX IF NOT EXISTS denuncias_imovel_uma_por_usuario
  ON public.denuncias_imovel (imovel_id, denunciante_user_id);

-- Duplicidade de endereço (CEP + número).
CREATE INDEX IF NOT EXISTS imoveis_endereco_cep_idx
  ON public.imoveis (endereco_cep);

-- -----------------------------------------------------------------------------
-- 3) RPC: aplicar veredito de moderação
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_aplicar_moderacao(
  p_imovel_id uuid,
  p_status text,
  p_motivo text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_atual public.imoveis%ROWTYPE;
  v_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  -- Defesa em profundidade: o GRANT já restringe a service_role; aqui valida quem chama.
  IF NOT (
    v_role = 'service_role'
    OR (auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'super_admin'))
  ) THEN
    RAISE EXCEPTION 'Moderacao restrita ao sistema e ao super_admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_status NOT IN ('aprovado', 'rejeitado') THEN
    RAISE EXCEPTION 'Status de moderacao invalido: %', p_status
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_status = 'rejeitado' AND coalesce(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'Rejeicao exige motivo'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_atual FROM public.imoveis WHERE id = p_imovel_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Imovel nao encontrado' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_atual.origem IS DISTINCT FROM 'proprietario' THEN
    RAISE EXCEPTION 'Imovel nao e de proprietario' USING ERRCODE = 'check_violation';
  END IF;

  -- Só avança a partir de 'em_analise': aprovado/rejeitado/pausado são estados finais do pipeline.
  IF v_atual.moderacao_status IS DISTINCT FROM 'em_analise' THEN
    RAISE EXCEPTION 'Transicao de moderacao invalida: de % para %', v_atual.moderacao_status, p_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_status = 'aprovado' THEN
    UPDATE public.imoveis
       SET moderacao_status = 'aprovado',
           moderacao_motivo = NULL,
           moderado_em = now(),
           publicado = true,
           publicado_em = coalesce(publicado_em, now()),
           status = 'ativo'::imovel_status
     WHERE id = p_imovel_id;
  ELSE
    UPDATE public.imoveis
       SET moderacao_status = 'rejeitado',
           moderacao_motivo = left(btrim(p_motivo), 1000),
           moderado_em = now(),
           publicado = false
     WHERE id = p_imovel_id;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.proprietario_aplicar_moderacao(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.proprietario_aplicar_moderacao(uuid, text, text)
  TO service_role;

-- -----------------------------------------------------------------------------
-- 4) RPC: denúncia de anúncio por usuário autenticado
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proprietario_denunciar_imovel(
  p_imovel_id uuid,
  p_motivo text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email_ok boolean;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_imovel public.imoveis%ROWTYPE;
  v_limiar int;
  v_total int;
  v_pausado boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticacao obrigatoria' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT (u.email_confirmed_at IS NOT NULL) INTO v_email_ok
    FROM auth.users u WHERE u.id = v_uid;
  IF NOT coalesce(v_email_ok, false) THEN
    RAISE EXCEPTION 'Confirme seu e-mail para denunciar um anuncio'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF char_length(v_motivo) < 5 OR char_length(v_motivo) > 500 THEN
    RAISE EXCEPTION 'O motivo deve ter entre 5 e 500 caracteres'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Trava a linha: a contagem e a pausa ficam consistentes sob denúncias concorrentes.
  SELECT * INTO v_imovel FROM public.imoveis WHERE id = p_imovel_id FOR UPDATE;
  IF NOT FOUND OR v_imovel.origem IS DISTINCT FROM 'proprietario' THEN
    RAISE EXCEPTION 'Anuncio nao encontrado' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_imovel.proprietario_user_id = v_uid THEN
    RAISE EXCEPTION 'Voce nao pode denunciar o proprio anuncio'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT (v_imovel.publicado AND v_imovel.moderacao_status = 'aprovado') THEN
    RAISE EXCEPTION 'Este anuncio nao esta publicado'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.denuncias_imovel (imovel_id, denunciante_user_id, motivo)
  VALUES (p_imovel_id, v_uid, v_motivo)
  ON CONFLICT (imovel_id, denunciante_user_id) DO NOTHING;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Voce ja denunciou este anuncio'
      USING ERRCODE = 'unique_violation';
  END IF;

  SELECT coalesce((SELECT c.denuncias_para_pausar FROM public.proprietario_config c WHERE c.id = true), 3)
    INTO v_limiar;

  SELECT count(*) INTO v_total
    FROM public.denuncias_imovel d
   WHERE d.imovel_id = p_imovel_id;

  IF v_total >= v_limiar THEN
    UPDATE public.imoveis
       SET publicado = false,
           moderacao_status = 'pausado',
           moderacao_motivo = 'Pausado automaticamente por denuncias',
           moderado_em = now()
     WHERE id = p_imovel_id;
    v_pausado := true;
  END IF;

  RETURN json_build_object('denuncias', v_total, 'limite', v_limiar, 'pausado', v_pausado);
END;
$function$;

REVOKE ALL ON FUNCTION public.proprietario_denunciar_imovel(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proprietario_denunciar_imovel(uuid, text) TO authenticated, service_role;
