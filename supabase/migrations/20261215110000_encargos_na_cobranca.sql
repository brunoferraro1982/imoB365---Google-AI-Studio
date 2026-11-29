-- Encargos incluídos na cobrança do aluguel (decisão do dono do produto).
--
-- Cada encargo (IPTU, condomínio, seguro e outras taxas) pode ser marcado com
-- "Incluir na cobrança do aluguel". Marcado, o valor entra na parcela mensal cobrada:
--
--   contrato_parcelas.valor (valor cobrado) = valor_base (aluguel) + encargos_incluidos
--
-- Aditiva e segura: só ADD COLUMN IF NOT EXISTS com padrão. Nenhuma linha existente é
-- alterada aqui. Parcelas já gravadas mantêm o valor atual (valor_base nulo = legado,
-- tratado como valor_base = valor). O recálculo das parcelas a vencer é feito pela
-- aplicação, ao salvar a locação.
--
-- Políticas de RLS: nenhuma tabela nova. As colunas novas seguem as políticas já
-- existentes de contratos e contrato_parcelas. Os GRANTs abaixo só reafirmam os
-- privilégios de authenticated/service_role que já existem; não ampliam para anon.

-- ---------------------------------------------------------------------------
-- contratos: quais encargos fixos entram na cobrança (IPTU, condomínio, seguro).
-- As taxas adicionais guardam o próprio flag dentro de taxas_adicionais (jsonb).
-- ---------------------------------------------------------------------------
ALTER TABLE public.contratos
  ADD COLUMN IF NOT EXISTS encargos_na_cobranca jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.contratos
  DROP CONSTRAINT IF EXISTS contratos_encargos_na_cobranca_objeto,
  ADD CONSTRAINT contratos_encargos_na_cobranca_objeto
    CHECK (jsonb_typeof(encargos_na_cobranca) = 'object');

COMMENT ON COLUMN public.contratos.encargos_na_cobranca IS
  'Flags de inclusão na cobrança do aluguel: objeto com valor_iptu, valor_condominio e valor_seguro (booleanos). Ausente = não incluído (apenas informativo).';

-- ---------------------------------------------------------------------------
-- contrato_parcelas: composição do valor cobrado.
-- ---------------------------------------------------------------------------
ALTER TABLE public.contrato_parcelas
  ADD COLUMN IF NOT EXISTS valor_base numeric,
  ADD COLUMN IF NOT EXISTS encargos_incluidos numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS encargos_detalhe jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.contrato_parcelas
  DROP CONSTRAINT IF EXISTS contrato_parcelas_encargos_incluidos_nao_negativos,
  ADD CONSTRAINT contrato_parcelas_encargos_incluidos_nao_negativos
    CHECK (encargos_incluidos >= 0);

ALTER TABLE public.contrato_parcelas
  DROP CONSTRAINT IF EXISTS contrato_parcelas_valor_base_nao_negativo,
  ADD CONSTRAINT contrato_parcelas_valor_base_nao_negativo
    CHECK (valor_base IS NULL OR valor_base >= 0);

COMMENT ON COLUMN public.contrato_parcelas.valor_base IS
  'Aluguel (valor base) desta parcela, sem encargos. Nulo em parcelas anteriores à regra de encargos: nesse caso o aluguel é o próprio valor.';
COMMENT ON COLUMN public.contrato_parcelas.encargos_incluidos IS
  'Soma dos encargos incluídos na cobrança desta parcela. valor (cobrado) = valor_base + encargos_incluidos.';
COMMENT ON COLUMN public.contrato_parcelas.encargos_detalhe IS
  'Encargos incluídos nesta parcela: array de {rotulo, valor}. Usado no recibo para mostrar cada encargo em linha separada.';

-- ---------------------------------------------------------------------------
-- GRANTs explícitos (lição de incidentes anteriores: não depender do default ACL).
-- Só concede o que já é necessário a authenticated/service_role; anon fica de fora.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON public.contratos TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contrato_parcelas TO authenticated, service_role;
