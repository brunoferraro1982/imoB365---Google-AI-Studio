-- =============================================================================
-- Moderação de anúncio PF: chave de TESTE (exceção somente para o DEV)
-- =============================================================================
-- Decisão do dono: para testar a publicação de pessoa física no dev, a checagem
-- de fotos pode ser contornada. Em PRODUÇÃO a regra não muda: a chave deve
-- permanecer ausente ou false.
--
-- proprietario_config é linha única com colunas tipadas (não chave/valor), então
-- a chave vira a coluna moderacao_teste_aprova.
--
-- - Default e valor inserido: FALSE.
-- - Quando true, a moderação pula SOMENTE a checagem de fotos (contagem mínima e
--   análise de imagem). Preço, CEP, CPF, texto, duplicidade e denúncias seguem.
-- - Ligar/desligar só pelo SQL direto no DEV. O trigger abaixo bloqueia alteração
--   vinda da API (roles authenticated/anon): mesmo um super_admin não consegue
--   ligar a chave pelo app.
--
-- Aplicação manual por ambiente (nunca automática). Em produção, aplicar só se
-- o dono autorizar; mesmo aplicada, o valor permanece false.
-- =============================================================================

ALTER TABLE public.proprietario_config
  ADD COLUMN IF NOT EXISTS moderacao_teste_aprova boolean NOT NULL DEFAULT false;

UPDATE public.proprietario_config
   SET moderacao_teste_aprova = false
 WHERE id = true;

CREATE OR REPLACE FUNCTION public.proprietario_config_protege_teste_aprova()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF NEW.moderacao_teste_aprova IS DISTINCT FROM OLD.moderacao_teste_aprova
     AND v_role IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'moderacao_teste_aprova so pode ser alterada via SQL direto no dev'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_proprietario_config_protege_teste_aprova ON public.proprietario_config;
CREATE TRIGGER trg_proprietario_config_protege_teste_aprova
  BEFORE UPDATE ON public.proprietario_config
  FOR EACH ROW
  EXECUTE FUNCTION public.proprietario_config_protege_teste_aprova();
