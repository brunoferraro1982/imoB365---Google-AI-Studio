-- Limite de fotos do anúncio PF: 8 (antes teto fixo de 20 no trigger).
-- O limite passa a viver em proprietario_config.max_fotos, e o trigger lê dali
-- (única fonte de verdade para tela e banco).

ALTER TABLE public.proprietario_config
  ADD COLUMN IF NOT EXISTS max_fotos int NOT NULL DEFAULT 8 CHECK (max_fotos >= 1);

UPDATE public.proprietario_config SET max_fotos = 8 WHERE id = true;

CREATE OR REPLACE FUNCTION public.tg_imovel_fotos_limite_proprietario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_origem text;
  v_count int;
  v_max int;
BEGIN
  SELECT i.origem INTO v_origem FROM public.imoveis i WHERE i.id = NEW.imovel_id;
  IF v_origem IS DISTINCT FROM 'proprietario' THEN
    RETURN NEW;
  END IF;

  -- Lock por imóvel: duas inserções concorrentes não ultrapassam o teto.
  PERFORM pg_advisory_xact_lock(hashtext('imovel_fotos_proprietario:' || NEW.imovel_id::text));

  SELECT coalesce(c.max_fotos, 8) INTO v_max FROM public.proprietario_config c WHERE c.id = true;
  v_max := coalesce(v_max, 8);

  SELECT count(*) INTO v_count FROM public.imovel_fotos f WHERE f.imovel_id = NEW.imovel_id;
  IF v_count >= v_max THEN
    RAISE EXCEPTION 'Limite de % fotos por imóvel atingido. Remova alguma foto antes de adicionar outra.', v_max
      USING ERRCODE = 'PR004';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tg_imovel_fotos_limite_proprietario() FROM PUBLIC, anon;
