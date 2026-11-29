-- Acesso do cliente (inquilino / proprietário) ao PRÓPRIO contrato de locação.
--
-- Critério de vínculo: contrato_partes.papel IN (locador, locatario, fiador) cujo
-- e-mail casa (case-insensitive) com o e-mail CONFIRMADO da conta logada. Mesmo
-- critério de public_meus_contratos() (não existe FK entre contrato_partes e
-- auth.users). Sem vínculo por CPF: a conta não guarda CPF verificado.
--
-- Todas as funções são SECURITY DEFINER e resolvem o usuário por auth.uid() —
-- nunca recebem e-mail ou identificador de usuário como parâmetro. Só devolvem
-- dados do próprio contrato; nenhuma vistoria, repasse, comissão ou lançamento
-- interno é exposto. CPF/CNPJ sai sempre mascarado do banco.
--
-- Não cria tabela nova: sem RLS/GRANT de tabela. Os GRANTs de EXECUTE abaixo são
-- explícitos (lição de 2026-07-24/25: não confiar no default ACL).

CREATE OR REPLACE FUNCTION public.mascarar_documento_cliente(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) = 11 THEN
      '***.***.' || substr(regexp_replace(p, '\D', '', 'g'), 7, 3) || '-'
        || substr(regexp_replace(p, '\D', '', 'g'), 10, 2)
    WHEN length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) = 14 THEN
      '**.***.***/****-' || substr(regexp_replace(p, '\D', '', 'g'), 13, 2)
    ELSE NULL
  END;
$$;

-- Papel do usuário logado no contrato de locação (locador > locatario > fiador),
-- ou NULL se ele não é parte do contrato. Exige e-mail confirmado.
CREATE OR REPLACE FUNCTION public.public_meu_papel_locacao(p_contrato_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT p.papel::text
  FROM public.contrato_partes p
  JOIN public.contratos c ON c.id = p.contrato_id
  JOIN auth.users u ON u.id = auth.uid()
  WHERE c.id = p_contrato_id
    AND c.tipo = 'locacao'
    AND c.status <> 'rascunho'
    AND p.papel IN ('locador', 'locatario', 'fiador')
    AND p.email IS NOT NULL
    AND lower(p.email) = lower(u.email)
    AND u.email_confirmed_at IS NOT NULL
  ORDER BY CASE p.papel WHEN 'locador' THEN 1 WHEN 'locatario' THEN 2 ELSE 3 END
  LIMIT 1;
$$;

-- Lista os contratos de locação do usuário logado (qualquer papel de locação).
CREATE OR REPLACE FUNCTION public.public_meus_contratos_locacao()
RETURNS TABLE(
  id uuid,
  numero text,
  status contrato_status,
  etapa_atual text,
  valor numeric,
  data_inicio date,
  data_fim date,
  papel parte_papel,
  imovel_titulo text,
  imovel_slug text,
  tenant_nome text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT x.id, x.numero, x.status, x.etapa_atual, x.valor, x.data_inicio, x.data_fim,
         x.papel, x.imovel_titulo, x.imovel_slug, x.tenant_nome
  FROM (
    SELECT DISTINCT ON (c.id)
      c.id, c.numero, c.status, c.etapa_atual, c.valor, c.data_inicio, c.data_fim,
      p.papel, i.titulo AS imovel_titulo, i.slug AS imovel_slug, t.nome AS tenant_nome,
      c.created_at
    FROM public.contrato_partes p
    JOIN public.contratos c ON c.id = p.contrato_id
    LEFT JOIN public.imoveis i ON i.id = c.imovel_id
    JOIN public.tenants t ON t.id = c.tenant_id
    JOIN auth.users u ON u.id = auth.uid()
    WHERE c.tipo = 'locacao'
      AND c.status <> 'rascunho'
      AND p.papel IN ('locador', 'locatario', 'fiador')
      AND p.email IS NOT NULL
      AND lower(p.email) = lower(u.email)
      AND u.email_confirmed_at IS NOT NULL
    ORDER BY c.id, CASE p.papel WHEN 'locador' THEN 1 WHEN 'locatario' THEN 2 ELSE 3 END
  ) x
  ORDER BY x.created_at DESC
  LIMIT 200;
$$;

-- Detalhe de UM contrato de locação do usuário logado. NULL se ele não é parte.
-- Inclui somente: dados do contrato, imóvel, partes de locação (nome + CPF mascarado,
-- sem e-mail/telefone/PIX), parcelas (valor, vencimento, pagamento, status) e
-- encargos previstos no contrato. Não inclui links de cobrança, ids do Asaas,
-- lançamentos, repasses, comissões nem vistorias.
CREATE OR REPLACE FUNCTION public.public_meu_contrato_locacao(p_contrato_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_papel text;
  v_result jsonb;
BEGIN
  v_papel := public.public_meu_papel_locacao(p_contrato_id);
  IF v_papel IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'papel', v_papel,
    'contrato', jsonb_build_object(
      'id', c.id,
      'numero', c.numero,
      'status', c.status,
      'etapa_atual', c.etapa_atual,
      'valor', c.valor,
      'data_inicio', c.data_inicio,
      'data_fim', c.data_fim,
      'valor_condominio', c.valor_condominio,
      'valor_iptu', c.valor_iptu,
      'valor_seguro', c.valor_seguro,
      'taxas_adicionais', c.taxas_adicionais
    ),
    'imovel', jsonb_build_object('titulo', i.titulo, 'slug', i.slug),
    'imobiliaria', t.nome,
    'partes', (
      SELECT coalesce(jsonb_agg(
        jsonb_build_object(
          'papel', pp.papel,
          'nome', pp.nome,
          'documento', public.mascarar_documento_cliente(pp.documento)
        ) ORDER BY CASE pp.papel WHEN 'locador' THEN 1 WHEN 'locatario' THEN 2 ELSE 3 END
      ), '[]'::jsonb)
      FROM public.contrato_partes pp
      WHERE pp.contrato_id = c.id
        AND pp.papel IN ('locador', 'locatario', 'fiador')
    ),
    'parcelas', (
      SELECT coalesce(jsonb_agg(
        jsonb_build_object(
          'id', cp.id,
          'numero', cp.numero,
          'valor', cp.valor,
          'data_vencimento', cp.data_vencimento,
          'data_pagamento', cp.data_pagamento,
          'status', cp.status
        ) ORDER BY cp.numero
      ), '[]'::jsonb)
      FROM public.contrato_parcelas cp
      WHERE cp.contrato_id = c.id
    )
  )
  INTO v_result
  FROM public.contratos c
  JOIN public.tenants t ON t.id = c.tenant_id
  LEFT JOIN public.imoveis i ON i.id = c.imovel_id
  WHERE c.id = p_contrato_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.mascarar_documento_cliente(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.public_meu_papel_locacao(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.public_meus_contratos_locacao() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.public_meu_contrato_locacao(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.public_meu_papel_locacao(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_meus_contratos_locacao() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_meu_contrato_locacao(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mascarar_documento_cliente(text) TO authenticated, service_role;

-- Rollback (não executar automaticamente):
-- DROP FUNCTION IF EXISTS public.public_meu_contrato_locacao(uuid);
-- DROP FUNCTION IF EXISTS public.public_meus_contratos_locacao();
-- DROP FUNCTION IF EXISTS public.public_meu_papel_locacao(uuid);
-- DROP FUNCTION IF EXISTS public.mascarar_documento_cliente(text);
