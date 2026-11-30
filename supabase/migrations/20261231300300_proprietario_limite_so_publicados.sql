-- Limite de anúncios do proprietário PF: conta SOMENTE imóveis no ar.
--
-- Decisão do dono: o teto (proprietario_config.limite_imoveis) conta apenas imóveis
-- publicados (publicado = true) e ativos (status = 'ativo'). Rascunho e em análise
-- não contam. Antes, a contagem e a checagem incluíam moderacao_status IN
-- ('em_analise','aprovado'), o que travava o proprietário com anúncios que ainda
-- não estavam no ar.
--
-- Mantém o teto de rascunhos (PR001 na criação de rascunho) e o advisory lock por
-- proprietário, que evita condição de corrida entre duas publicações simultâneas.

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

  -- (a) Teto de anúncios no ar: só publicado = true e status = 'ativo' contam.
  IF NEW.publicado = true AND NEW.status = 'ativo'::imovel_status THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.proprietario_user_id::text));

    SELECT COALESCE((SELECT limite_imoveis FROM public.proprietario_config WHERE id), 2)
      INTO v_limite;

    SELECT count(*) INTO v_count
      FROM public.imoveis
     WHERE origem = 'proprietario'
       AND proprietario_user_id = NEW.proprietario_user_id
       AND id <> NEW.id
       AND publicado = true
       AND status = 'ativo'::imovel_status;

    IF v_count >= v_limite THEN
      RAISE EXCEPTION 'Você já tem % anúncios no ar. Despublique um para publicar outro.', v_limite
        USING ERRCODE = 'PR001';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
