-- Dedução opcional de encargos no repasse/recibo do locador (decisão do dono do produto).
--
-- Por padrão (desligado), os encargos marcados como "incluir na cobrança do aluguel"
-- são apenas informativos no recibo e no comprovante do locador: líquido = recebido.
-- Ligado pelo responsável pelo contrato, esses encargos aparecem como descontos do
-- valor recebido pelo locador (total recebido bruto - encargos pagos = líquido).
--
-- Aditiva e segura: só ADD COLUMN IF NOT EXISTS com padrão false. Não altera parcelas,
-- boletos nem repasses existentes; só muda a apresentação do recibo/comprovante.
--
-- RLS/GRANT: nenhuma tabela nova. A coluna herda as políticas e os privilégios de
-- contratos (table-level GRANT para authenticated/service_role já existente; GRANTs
-- de coluna não são necessários nesse caso).

ALTER TABLE public.contratos
  ADD COLUMN IF NOT EXISTS deduzir_encargos_do_locador boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.contratos.deduzir_encargos_do_locador IS
  'Quando true, os encargos incluídos na cobrança do aluguel são descontados do valor recebido pelo locador no recibo e no comprovante anual. Padrão false: apenas informativo.';
