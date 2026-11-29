-- DIMOB: tabela oficial de municípios (Anexo A da Receita, código TOM/SIAFI de 4 dígitos).
--
-- Decisão do dono: o código TOM do imóvel e do declarante vem desta tabela (lookup por UF +
-- município normalizado), não mais de tenants.dimob_tom_municipios digitado à mão. O código
-- IBGE NÃO serve: o PGD recusa o R01 com código inválido.
--
-- Carga: pela tela do super admin (/admin/dimob-municipios), a partir dos arquivos .htm do
-- Anexo A (um por UF). Reimportação faz upsert pela chave (uf, nome).
--
-- Leitura: qualquer usuário autenticado (o gerador e o cadastro do declarante consultam).
-- Escrita: somente super_admin (RLS). GRANT explícito nos roles, para não depender do default
-- ACL (lição de produção: tabela criada fora do Studio não herda o grant automático).

CREATE TABLE IF NOT EXISTS public.dimob_municipios (
  uf char(2) NOT NULL,
  nome text NOT NULL,
  codigo char(4) NOT NULL,
  PRIMARY KEY (uf, nome),
  CONSTRAINT dimob_municipios_uf_valida CHECK (uf ~ '^[A-Z]{2}$'),
  CONSTRAINT dimob_municipios_codigo_valido CHECK (codigo ~ '^[0-9]{4}$')
);

COMMENT ON TABLE public.dimob_municipios IS 'DIMOB: municípios com código TOM/SIAFI (Anexo A da Receita). nome normalizado: sem acento, caixa alta.';

ALTER TABLE public.dimob_municipios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dimob_municipios_read ON public.dimob_municipios;
CREATE POLICY dimob_municipios_read ON public.dimob_municipios
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS dimob_municipios_super_admin_write ON public.dimob_municipios;
CREATE POLICY dimob_municipios_super_admin_write ON public.dimob_municipios
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dimob_municipios TO authenticated, service_role;

-- Município do cadastro do declarante (texto normalizado, chave para o lookup de TOM e para
-- a conferência do CEP). Aditiva: linhas existentes ficam com nulo até o cadastro ser salvo.
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS dimob_municipio_nome text;

COMMENT ON COLUMN public.tenants.dimob_municipio_nome IS 'DIMOB: município do declarante (nome normalizado, como na tabela dimob_municipios). Fonte do código TOM do declarante.';
