-- DIMOB: dados do declarante e códigos TOM por município, no cadastro do próprio tenant.
--
-- Decisão do dono: o gerador do arquivo DIMOB não inventa dados do declarante. A
-- imobiliária/corretor preenche aqui (uma vez) e a tela de geração bloqueia até estarem
-- completos. Colunas novas com padrão nulo/vazio: aditiva e segura. A tabela tenants já
-- tem GRANT e RLS (tenants_admin_update exige admin), então nenhum GRANT novo é necessário.
--
-- Leiaute conforme especificação interna, pendente de conferência com o programa oficial.

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS dimob_nome_empresarial text,
  ADD COLUMN IF NOT EXISTS dimob_cpf_responsavel text,
  ADD COLUMN IF NOT EXISTS dimob_logradouro text,
  ADD COLUMN IF NOT EXISTS dimob_numero text,
  ADD COLUMN IF NOT EXISTS dimob_complemento text,
  ADD COLUMN IF NOT EXISTS dimob_bairro text,
  ADD COLUMN IF NOT EXISTS dimob_cep text,
  ADD COLUMN IF NOT EXISTS dimob_uf text,
  ADD COLUMN IF NOT EXISTS dimob_codigo_municipio text,
  ADD COLUMN IF NOT EXISTS dimob_tom_municipios jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.tenants
  DROP CONSTRAINT IF EXISTS tenants_dimob_uf_valida,
  ADD CONSTRAINT tenants_dimob_uf_valida
    CHECK (dimob_uf IS NULL OR dimob_uf ~ '^[A-Z]{2}$'),
  DROP CONSTRAINT IF EXISTS tenants_dimob_codigo_municipio_valido,
  ADD CONSTRAINT tenants_dimob_codigo_municipio_valido
    CHECK (dimob_codigo_municipio IS NULL OR dimob_codigo_municipio ~ '^[0-9]{4}$');

COMMENT ON COLUMN public.tenants.dimob_nome_empresarial IS 'DIMOB: nome empresarial do declarante (R01). Só ASCII, gravado em caixa alta pelo gerador.';
COMMENT ON COLUMN public.tenants.dimob_cpf_responsavel IS 'DIMOB: CPF do responsável pela declaração (R01). Dígitos.';
COMMENT ON COLUMN public.tenants.dimob_tom_municipios IS 'DIMOB: mapa "CIDADE/UF" normalizado -> código TOM de 4 dígitos, para os imóveis (R02).';
