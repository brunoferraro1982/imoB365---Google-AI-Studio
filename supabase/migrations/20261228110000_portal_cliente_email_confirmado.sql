-- Portal do cliente: contrato só para e-mail CONFIRMADO, em TODAS as RPCs que
-- devolvem contrato ao cliente.
--
-- Decisão do dono: o cliente (inquilino, locador, fiador/vendedor) vê SOMENTE o
-- próprio contrato, e só com e-mail confirmado na conta. Até esta migração,
-- public_meus_contratos() (listagem geral de venda/locação em /conta/contratos)
-- casava o e-mail sem exigir auth.users.email_confirmed_at. As RPCs de locação já
-- exigiam; aqui todas são recriadas com a mesma checagem para ficar explícito e
-- auditável no histórico de migrations.
--
-- Regras mantidas:
-- - SECURITY DEFINER + search_path fixo ('public').
-- - Usuário resolvido SEMPRE por auth.uid(); nenhum e-mail/id vem do cliente.
-- - Vínculo: contrato_partes.email (case-insensitive) = auth.users.email, e
--   auth.users.email_confirmed_at IS NOT NULL.
-- - CPF/CNPJ sai mascarado (mascarar_documento_cliente, não alterado aqui).
-- - EXECUTE: authenticated e service_role. REVOKE de PUBLIC e anon.
--
-- Não cria tabela: sem RLS/GRANT de tabela. Assinaturas de retorno inalteradas,
-- então CREATE OR REPLACE é compatível com os clientes atuais.

-- ---------------------------------------------------------------------------
-- 1) Listagem geral (venda + locação) — /conta/contratos
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_meus_contratos()
RETURNS TABLE(
  id uuid,
  numero text,
  tipo contrato_tipo,
  status contrato_status,
  etapa_atual text,
  valor numeric,
  data_inicio date,
  data_fim date,
  papel parte_papel,
  imovel_id uuid,
  imovel_titulo text,
  imovel_slug text,
  tenant_nome text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    c.id, c.numero, c.tipo, c.status, c.etapa_atual, c.valor, c.data_inicio, c.data_fim,
    p.papel,
    i.id, i.titulo, i.slug,
    t.nome AS tenant_nome
  FROM public.contrato_partes p
  JOIN public.contratos c ON c.id = p.contrato_id
  LEFT JOIN public.imoveis i ON i.id = c.imovel_id
  JOIN public.tenants t ON t.id = c.tenant_id
  JOIN auth.users u ON u.id = auth.uid()
  WHERE p.papel IN ('vendedor', 'locador')
    AND p.email IS NOT NULL
    AND lower(p.email) = lower(u.email)
    AND u.email_confirmed_at IS NOT NULL
  ORDER BY c.created_at DESC
  LIMIT 200;
$$;

-- ---------------------------------------------------------------------------
-- 2) Helpers e RPCs de locação (já checavam; recriadas com o mesmo corpo)
-- ---------------------------------------------------------------------------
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

-- Detalhe de UM contrato de locação. Delega o vínculo a public_meu_papel_locacao()
-- (que já exige e-mail confirmado). Não expõe e-mail, telefone, PIX, ids de
-- cobrança, lançamentos, repasses, comissões nem vistorias.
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
  -- Guarda explícita de e-mail confirmado (além da checagem em public_meu_papel_locacao).
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;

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

-- ---------------------------------------------------------------------------
-- GRANTs explícitos (não confiar no default ACL do self-host).
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.public_meus_contratos() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.public_meu_papel_locacao(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.public_meus_contratos_locacao() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.public_meu_contrato_locacao(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.public_meus_contratos() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_meu_papel_locacao(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_meus_contratos_locacao() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_meu_contrato_locacao(uuid) TO authenticated, service_role;

-- Rollback (não executar automaticamente): reaplicar as definições anteriores de
-- 20260728250000 (public_meus_contratos, sem o email_confirmed_at) e de
-- 20261215100000 (demais RPCs).
