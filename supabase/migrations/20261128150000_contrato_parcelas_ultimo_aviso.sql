-- Régua de cobrança: registra quando a última cobrança foi enviada para evitar reenvio no mesmo dia.
-- Aditiva: coluna nova, nula por padrão; nenhuma linha existente é alterada.

ALTER TABLE public.contrato_parcelas
  ADD COLUMN IF NOT EXISTS ultimo_aviso_em timestamptz;

COMMENT ON COLUMN public.contrato_parcelas.ultimo_aviso_em IS 'Data e hora do último aviso de cobrança enviado (régua por WhatsApp).';
