-- =============================================================================
-- Anúncio de proprietário PF sem cadastro prévio (CPF e termos no envio).
--
-- Antes: proprietario_uid_autorizado exigia profiles.tipo_usuario = 'proprietario',
-- e isso só acontecia depois de CPF + aceite dos termos (become_proprietario).
-- Agora: um cliente com e-mail confirmado pode criar e editar o RASCUNHO do
-- próprio anúncio em /conta/meus-imoveis. Rascunho é privado (RLS de dono) e não
-- é publicado nem visível ao público.
--
-- O envio para análise continua exigindo, nesta ordem, tudo no banco:
--   a) tipo_usuario = 'proprietario' (só entra por become_proprietario, que exige
--      o aceite dos Termos do Proprietário) — NOVO check explícito aqui;
--   b) CPF cadastrado (cadastrar_cpf_proprietario);
--   c) aceite dos termos do imóvel para este imóvel.
--
-- Base: definições VIGENTES no dev (pg_get_functiondef).
-- Idempotente (CREATE OR REPLACE). Aplicação: manual, por ambiente.
-- =============================================================================

-- Dono com e-mail confirmado, cliente (rascunho) ou proprietário. Profissional
-- (corretor/imobiliária) continua fora: anúncio de proprietário é só PF.
CREATE OR REPLACE FUNCTION public.proprietario_uid_autorizado()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ok boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessao invalida' USING ERRCODE = '28000';
  END IF;

  SELECT (u.email_confirmed_at IS NOT NULL
          AND p.tipo_usuario IN ('cliente', 'proprietario'))
    INTO v_ok
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
   WHERE u.id = v_uid;

  IF NOT COALESCE(v_ok, false) THEN
    RAISE EXCEPTION 'Acesso restrito a proprietario com e-mail confirmado' USING ERRCODE = '42501';
  END IF;

  RETURN v_uid;
END
$function$;

-- Envio para análise: mesmo corpo do dev + check explícito de tipo 'proprietario'.
CREATE OR REPLACE FUNCTION public.proprietario_enviar_para_analise(p_imovel_id uuid, p_aceite_imovel_versao_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  -- (a) NOVO: o envio exige o cadastro de proprietário concluído (become_proprietario,
  --     que só roda depois do aceite dos Termos do Proprietário).
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE p.id = v_uid
       AND p.tipo_usuario = 'proprietario'
  ) INTO v_ok;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'Complete seu cadastro de proprietario (CPF e termos) antes de enviar o anuncio'
      USING ERRCODE = 'P0001';
  END IF;

  -- (b) cadastro obrigatório (CPF): guardado somente como hash (decisão do dono, sem cifra)
  SELECT EXISTS (
    SELECT 1 FROM public.proprietarios_perfil pp
     WHERE pp.user_id = v_uid
       AND NULLIF(pp.cpf_hash, '') IS NOT NULL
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
$function$;
