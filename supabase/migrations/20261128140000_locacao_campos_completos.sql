-- Locação: campos completos de partes (dados bancários e endereço estruturado),
-- contrato (encerramento, entrega de chaves, termo aditivo, renovações, regra de
-- comissão do primeiro aluguel) e cobrança Asaas por parcela.
-- Aditiva e segura: somente ADD COLUMN IF NOT EXISTS e constraints novas sobre
-- colunas novas (nulas ou com padrão). Nenhuma coluna existente é removida ou alterada.
-- Aplicar somente após aprovação (dev primeiro, produção depois). Não aplicar automaticamente.

-- ---------------------------------------------------------------------------
-- contrato_partes
-- ---------------------------------------------------------------------------
ALTER TABLE public.contrato_partes
  ADD COLUMN IF NOT EXISTS chave_pix text,
  ADD COLUMN IF NOT EXISTS cep text,
  ADD COLUMN IF NOT EXISTS logradouro text,
  ADD COLUMN IF NOT EXISTS numero text,
  ADD COLUMN IF NOT EXISTS complemento text,
  ADD COLUMN IF NOT EXISTS bairro text,
  ADD COLUMN IF NOT EXISTS cidade text,
  ADD COLUMN IF NOT EXISTS uf text;

ALTER TABLE public.contrato_partes
  DROP CONSTRAINT IF EXISTS contrato_partes_uf_valida,
  ADD CONSTRAINT contrato_partes_uf_valida
    CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$');

COMMENT ON COLUMN public.contrato_partes.chave_pix IS 'Chave PIX do proprietário/parte para repasse de aluguel. Dado sensível: não expor em listagens públicas.';
COMMENT ON COLUMN public.contrato_partes.cep IS 'CEP do endereço da parte (somente dígitos ou formatado, validado no cliente).';
COMMENT ON COLUMN public.contrato_partes.logradouro IS 'Logradouro (rua, avenida etc.) do endereço da parte.';
COMMENT ON COLUMN public.contrato_partes.numero IS 'Número do imóvel/endereço da parte (texto, aceita S/N).';
COMMENT ON COLUMN public.contrato_partes.complemento IS 'Complemento do endereço da parte (apto, bloco, sala etc.).';
COMMENT ON COLUMN public.contrato_partes.bairro IS 'Bairro do endereço da parte.';
COMMENT ON COLUMN public.contrato_partes.cidade IS 'Cidade do endereço da parte.';
COMMENT ON COLUMN public.contrato_partes.uf IS 'Unidade federativa do endereço da parte, 2 letras maiúsculas (ex.: SP). Nulo quando não informado.';

-- ---------------------------------------------------------------------------
-- contratos
-- ---------------------------------------------------------------------------
ALTER TABLE public.contratos
  ADD COLUMN IF NOT EXISTS comissao_primeiro_aluguel_retida boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS encerramento_tipo text,
  ADD COLUMN IF NOT EXISTS encerrado_em date,
  ADD COLUMN IF NOT EXISTS encerramento_motivo text,
  ADD COLUMN IF NOT EXISTS chaves_entregues_em date,
  ADD COLUMN IF NOT EXISTS chaves_observacoes text,
  ADD COLUMN IF NOT EXISTS termo_aditivo text,
  ADD COLUMN IF NOT EXISTS renovacoes jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.contratos
  DROP CONSTRAINT IF EXISTS contratos_encerramento_tipo_valido,
  ADD CONSTRAINT contratos_encerramento_tipo_valido
    CHECK (encerramento_tipo IS NULL OR encerramento_tipo IN ('termino_regular', 'distrato'));

COMMENT ON COLUMN public.contratos.comissao_primeiro_aluguel_retida IS 'Quando verdadeiro, a comissão do primeiro aluguel fica retida (não é repassada/paga ao corretor no fluxo padrão). Padrão: falso.';
COMMENT ON COLUMN public.contratos.encerramento_tipo IS 'Tipo de encerramento do contrato: termino_regular ou distrato. Nulo enquanto o contrato não foi encerrado.';
COMMENT ON COLUMN public.contratos.encerrado_em IS 'Data em que o contrato foi encerrado (término regular ou distrato).';
COMMENT ON COLUMN public.contratos.encerramento_motivo IS 'Motivo/observação do encerramento do contrato (texto livre).';
COMMENT ON COLUMN public.contratos.chaves_entregues_em IS 'Data em que as chaves do imóvel foram entregues ao locatário.';
COMMENT ON COLUMN public.contratos.chaves_observacoes IS 'Observações sobre a entrega/devolução das chaves (texto livre).';
COMMENT ON COLUMN public.contratos.termo_aditivo IS 'Referência ao termo aditivo do contrato (texto livre: número, descrição ou caminho do arquivo).';
COMMENT ON COLUMN public.contratos.renovacoes IS 'Histórico de renovações do contrato: array JSON de objetos com os dados de cada renovação. Padrão: array vazio.';

-- ---------------------------------------------------------------------------
-- contrato_parcelas (cobrança Asaas)
-- ---------------------------------------------------------------------------
ALTER TABLE public.contrato_parcelas
  ADD COLUMN IF NOT EXISTS asaas_payment_id text,
  ADD COLUMN IF NOT EXISTS boleto_url text,
  ADD COLUMN IF NOT EXISTS linha_digitavel text,
  ADD COLUMN IF NOT EXISTS pix_copia_cola text,
  ADD COLUMN IF NOT EXISTS pix_qrcode_url text,
  ADD COLUMN IF NOT EXISTS cobranca_status text;

COMMENT ON COLUMN public.contrato_parcelas.asaas_payment_id IS 'ID cobrança no Asaas (payment) gerada para esta parcela.';
COMMENT ON COLUMN public.contrato_parcelas.boleto_url IS 'URL do boleto bancário da parcela (Asaas). Link temporário, não tratar como permanente.';
COMMENT ON COLUMN public.contrato_parcelas.linha_digitavel IS 'Linha digitável do boleto da parcela.';
COMMENT ON COLUMN public.contrato_parcelas.pix_copia_cola IS 'Código PIX copia e cola da cobrança da parcela.';
COMMENT ON COLUMN public.contrato_parcelas.pix_qrcode_url IS 'URL da imagem do QR Code PIX da cobrança da parcela.';
COMMENT ON COLUMN public.contrato_parcelas.cobranca_status IS 'Status da cobrança Asaas da parcela. Valores esperados (sem CHECK rígido): nao_gerada, gerada, pago, vencido.';

-- ---------------------------------------------------------------------------
-- ROLLBACK (NÃO executar automaticamente; apaga dados das colunas acima).
-- Manter comentado. Usar somente se a migration precisar ser revertida manualmente.
--
-- ALTER TABLE public.contrato_parcelas
--   DROP COLUMN IF EXISTS cobranca_status,
--   DROP COLUMN IF EXISTS pix_qrcode_url,
--   DROP COLUMN IF EXISTS pix_copia_cola,
--   DROP COLUMN IF EXISTS linha_digitavel,
--   DROP COLUMN IF EXISTS boleto_url,
--   DROP COLUMN IF EXISTS asaas_payment_id;
--
-- ALTER TABLE public.contratos
--   DROP CONSTRAINT IF EXISTS contratos_encerramento_tipo_valido,
--   DROP COLUMN IF EXISTS renovacoes,
--   DROP COLUMN IF EXISTS termo_aditivo,
--   DROP COLUMN IF EXISTS chaves_observacoes,
--   DROP COLUMN IF EXISTS chaves_entregues_em,
--   DROP COLUMN IF EXISTS encerramento_motivo,
--   DROP COLUMN IF EXISTS encerrado_em,
--   DROP COLUMN IF EXISTS encerramento_tipo,
--   DROP COLUMN IF EXISTS comissao_primeiro_aluguel_retida;
--
-- ALTER TABLE public.contrato_partes
--   DROP CONSTRAINT IF EXISTS contrato_partes_uf_valida,
--   DROP COLUMN IF EXISTS uf,
--   DROP COLUMN IF EXISTS cidade,
--   DROP COLUMN IF EXISTS bairro,
--   DROP COLUMN IF EXISTS complemento,
--   DROP COLUMN IF EXISTS numero,
--   DROP COLUMN IF EXISTS logradouro,
--   DROP COLUMN IF EXISTS cep,
--   DROP COLUMN IF EXISTS chave_pix;
