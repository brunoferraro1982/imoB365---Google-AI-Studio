-- Garantia locatícia única por contrato de locação.
--
-- Lei 8.245/1991, art. 37, parágrafo único: é vedado cumular mais de uma garantia no mesmo
-- contrato. A regra vale para as garantias do art. 37 (caução, fiança, seguro-fiança e título de
-- capitalização). Seguro incêndio é obrigação de seguro do imóvel, não garantia locatícia, por isso
-- não entra na contagem.
--
-- A trigger é a barreira real no servidor: cobre o RPC de criação, a edição do wizard e a aba de
-- garantias do contrato, independente do cliente. O advisory lock por contrato evita que duas
-- inserções concorrentes passem juntas pela checagem.

CREATE OR REPLACE FUNCTION public.tg_locacao_garantia_unica()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.ativo IS TRUE AND NEW.tipo IN ('caucao', 'fiador', 'seguro_fianca', 'titulo_capitalizacao') THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.contrato_id::text));
    IF EXISTS (
      SELECT 1
        FROM public.locacao_garantias g
       WHERE g.contrato_id = NEW.contrato_id
         AND g.id <> NEW.id
         AND g.ativo IS TRUE
         AND g.tipo IN ('caucao', 'fiador', 'seguro_fianca', 'titulo_capitalizacao')
    ) THEN
      RAISE EXCEPTION 'A lei não permite mais de uma garantia no mesmo contrato. Escolha uma.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_locacao_garantia_unica() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_locacao_garantia_unica ON public.locacao_garantias;
CREATE TRIGGER trg_locacao_garantia_unica
  BEFORE INSERT OR UPDATE OF ativo, tipo, contrato_id ON public.locacao_garantias
  FOR EACH ROW EXECUTE FUNCTION public.tg_locacao_garantia_unica();
