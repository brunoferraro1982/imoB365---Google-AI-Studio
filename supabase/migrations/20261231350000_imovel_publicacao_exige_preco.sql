-- Imóvel publicado precisa de preço maior que zero.
--
-- Bug real: um imóvel de corretor foi publicado com preco = 0,00 — a tela tinha "Preço (R$) *"
-- mas nada no banco impedia publicar sem preço (a coluna tem default 0).
--
-- Regra: publicado = true exige preco > 0. Rascunho pode ficar sem preço.
-- O trigger só dispara quando a publicação ou o preço mudam (INSERT incluso), então edições
-- de outros campos em imóveis legados não são bloqueadas por causa de um preço antigo.
-- Não altera nenhuma policy de RLS nem grant.

CREATE OR REPLACE FUNCTION public.tg_imovel_publicacao_exige_preco()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  IF NEW.publicado IS TRUE
     AND (TG_OP = 'INSERT'
          OR OLD.publicado IS DISTINCT FROM NEW.publicado
          OR OLD.preco IS DISTINCT FROM NEW.preco)
     AND coalesce(NEW.preco, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe o preço do imóvel (maior que zero) para publicar.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS tg_imovel_publicacao_exige_preco ON public.imoveis;
CREATE TRIGGER tg_imovel_publicacao_exige_preco
  BEFORE INSERT OR UPDATE ON public.imoveis
  FOR EACH ROW EXECUTE FUNCTION public.tg_imovel_publicacao_exige_preco();
