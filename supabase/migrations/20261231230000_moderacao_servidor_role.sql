-- =============================================================================
-- Moderação automática (cron do servidor) sem depender do claim JWT.
--
-- Causa: a chave sb_secret_ não preenche request.jwt.claim.role; a checagem
-- só por claim respondia "Moderacao restrita ao sistema e ao super_admin" ao
-- cron. Correção: aceitar também o papel efetivo da requisição (GUC role =
-- service_role, definido pelo PostgREST). Continuam valendo: GRANT EXECUTE só
-- para service_role (anon/authenticated sem EXECUTE), checagem de super_admin
-- e a validação de transição (só a partir de em_analise). Base: definição
-- VIGENTE no dev (pg_get_functiondef), alterando somente a checagem de papel.
-- Idempotente. Aplicação manual por ambiente (nunca automática).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.proprietario_aplicar_moderacao(p_imovel_id uuid, p_status text, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_atual public.imoveis%ROWTYPE;
  -- Papel efetivo da requisição (PostgREST seta o GUC role). A chave sb_secret_ não
  -- preenche request.jwt.claim.role, então o claim sozinho bloqueava o sistema.
  v_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_db_role text := coalesce(current_setting('role', true), '');
BEGIN
  -- Defesa em profundidade: o GRANT já restringe a service_role; aqui valida quem chama.
  IF NOT (
    v_role = 'service_role'
    OR v_db_role = 'service_role'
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
$function$
