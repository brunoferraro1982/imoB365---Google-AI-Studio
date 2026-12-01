-- =============================================================================
-- Rascunho de anúncio criado por CLIENTE expira em 3 dias sem aceite dos termos.
--
-- Decisão do dono: cliente comum pode salvar rascunho de anúncio sem virar
-- anunciante e sem aceitar os Termos do Proprietário. Ele tem 3 DIAS para aceitar
-- e concluir o envio. Sem aceite nesse prazo, o rascunho é excluído automaticamente.
--
-- 1) imoveis.rascunho_expira_em: preenchida (now() + 3 dias) quando o rascunho é
--    criado por cliente (origem='proprietario' e o dono ainda não é anunciante).
--    Só o servidor define o valor: o dono não consegue estender nem apagar o prazo
--    (trigger preserva o valor anterior em UPDATE). Limpa (NULL) quando:
--      - um aceite de termos é registrado para o imóvel ou para o dono;
--      - o rascunho deixa de ser rascunho (enviado para análise, etc.).
-- 2) limpar_rascunhos_cliente_expirados(): apaga os rascunhos vencidos, SEM aceite
--    e NÃO publicados, e devolve os caminhos dos objetos do bucket proprietario-fotos
--    para a rota de cron remover (o banco não consegue apagar objetos do Storage).
--    aceites_termos é imutável e tem FK para imoveis: um imóvel com aceite nunca
--    some, mesmo se a checagem falhar.
--
-- Base: definições VIGENTES no dev (pg_get_functiondef / pg_constraint), não cópia
-- de migração antiga. Idempotente. Aplicação: manual, por ambiente (nunca
-- automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Coluna
-- -----------------------------------------------------------------------------
ALTER TABLE public.imoveis ADD COLUMN IF NOT EXISTS rascunho_expira_em timestamptz;

COMMENT ON COLUMN public.imoveis.rascunho_expira_em IS
  'Rascunho de cliente (sem aceite dos Termos do Proprietário): prazo final para aceitar e enviar. NULL = sem prazo.';

-- -----------------------------------------------------------------------------
-- 2) Helper: o dono já é anunciante? (tipo proprietario OU aceite dos termos do proprietário)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._usuario_e_anunciante(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
           SELECT 1 FROM public.profiles p
            WHERE p.id = p_uid
              AND p.tipo_usuario = 'proprietario'
         )
      OR EXISTS (
           SELECT 1
             FROM public.aceites_termos a
             JOIN public.termos_versoes t ON t.id = a.termo_versao_id
            WHERE a.user_id = p_uid
              AND t.tipo = 'proprietario'
         );
$function$;

REVOKE ALL ON FUNCTION public._usuario_e_anunciante(uuid) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Trigger BEFORE INSERT/UPDATE em imoveis: define e protege o prazo
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_imovel_rascunho_prazo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origem = 'proprietario'
       AND NEW.moderacao_status = 'rascunho'
       AND NEW.proprietario_user_id IS NOT NULL
       AND NOT public._usuario_e_anunciante(NEW.proprietario_user_id) THEN
      NEW.rascunho_expira_em := now() + interval '3 days';
    ELSE
      NEW.rascunho_expira_em := NULL;
    END IF;
  ELSE
    -- UPDATE: o dono não altera o prazo. Só o aceite (bypass de transação
    -- 'app.rascunho_prazo') ou a saída do status de rascunho limpam o campo.
    IF NEW.moderacao_status IS DISTINCT FROM 'rascunho'
       OR coalesce(current_setting('app.rascunho_prazo', true), '') = 'liberado' THEN
      NEW.rascunho_expira_em := NULL;
    ELSE
      NEW.rascunho_expira_em := OLD.rascunho_expira_em;
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS tg_imovel_rascunho_prazo ON public.imoveis;
CREATE TRIGGER tg_imovel_rascunho_prazo
  BEFORE INSERT OR UPDATE ON public.imoveis
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_imovel_rascunho_prazo();

-- -----------------------------------------------------------------------------
-- 4) Trigger AFTER INSERT em aceites_termos: aceite limpa o prazo do(s) rascunho(s)
--    do imóvel aceito e de todos os rascunhos do mesmo dono.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_aceite_limpa_rascunho_prazo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM set_config('app.rascunho_prazo', 'liberado', true);

  UPDATE public.imoveis
     SET rascunho_expira_em = NULL
   WHERE rascunho_expira_em IS NOT NULL
     AND (id = NEW.imovel_id OR proprietario_user_id = NEW.user_id);

  -- Desliga o bypass: o GUC é de transação e não deve sobreviver a esta escrita.
  PERFORM set_config('app.rascunho_prazo', '', true);
  RETURN NULL;
END
$function$;

DROP TRIGGER IF EXISTS tg_aceite_limpa_rascunho_prazo ON public.aceites_termos;
CREATE TRIGGER tg_aceite_limpa_rascunho_prazo
  AFTER INSERT ON public.aceites_termos
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_aceite_limpa_rascunho_prazo();

-- -----------------------------------------------------------------------------
-- 5) Limpeza: apaga rascunhos de cliente vencidos e sem nenhum aceite.
--    Retorna { removidos: n, objetos: [ { imovel_id, uid, paths: [...] } ] }.
--    A rota /api/public/cron/rascunhos-expirados remove os objetos do Storage
--    (bucket proprietario-fotos) com base nessa lista.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.limpar_rascunhos_cliente_expirados()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_objetos jsonb := '[]'::jsonb;
  v_removidos int := 0;
  v_paths jsonb;
BEGIN
  FOR r IN
    SELECT i.id, i.proprietario_user_id
      FROM public.imoveis i
     WHERE i.origem = 'proprietario'
       AND i.publicado = false
       AND i.moderacao_status = 'rascunho'
       AND i.rascunho_expira_em IS NOT NULL
       AND i.rascunho_expira_em < now()
       -- Nunca apagar imóvel com aceite (do imóvel ou do dono) nem com contrato.
       AND NOT EXISTS (
             SELECT 1 FROM public.aceites_termos a
              WHERE a.imovel_id = i.id
                 OR (i.proprietario_user_id IS NOT NULL AND a.user_id = i.proprietario_user_id)
           )
       AND NOT EXISTS (SELECT 1 FROM public.contratos c WHERE c.imovel_id = i.id)
     FOR UPDATE OF i SKIP LOCKED
  LOOP
    SELECT coalesce(jsonb_agg(p), '[]'::jsonb) INTO v_paths
      FROM (
        SELECT f.storage_path AS p FROM public.imovel_fotos f
         WHERE f.imovel_id = r.id AND f.storage_path IS NOT NULL
        UNION
        SELECT f.storage_path_original AS p FROM public.imovel_fotos f
         WHERE f.imovel_id = r.id AND f.storage_path_original IS NOT NULL
      ) x;

    v_objetos := v_objetos || jsonb_build_array(jsonb_build_object(
      'imovel_id', r.id,
      'uid', r.proprietario_user_id,
      'paths', v_paths
    ));

    DELETE FROM public.imovel_fotos WHERE imovel_id = r.id;
    DELETE FROM public.imoveis WHERE id = r.id;
    v_removidos := v_removidos + 1;
  END LOOP;

  RETURN jsonb_build_object('removidos', v_removidos, 'objetos', v_objetos);
END
$function$;

REVOKE ALL ON FUNCTION public.limpar_rascunhos_cliente_expirados() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.limpar_rascunhos_cliente_expirados() TO service_role;
