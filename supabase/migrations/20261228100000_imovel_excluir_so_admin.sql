-- Exclusão de imóvel restrita a admin e super_admin.
--
-- Decisão do dono: só `admin` (do tenant do imóvel) e `super_admin` excluem imóvel.
-- Corretores (`broker`), atendentes, jurídico e financeiro não excluem.
--
-- Parte 1 — RLS de DELETE em public.imoveis.
--   A policy `imoveis_broker_write` era FOR ALL (inclusive DELETE) para qualquer membro do
--   tenant. Ela é substituída por duas policies separadas, FOR INSERT e FOR UPDATE, com a mesma
--   condição de membership: INSERT/UPDATE do corretor continuam exatamente como eram.
--   Não há policy de DELETE para `authenticated` além de `imoveis_admin_write` (admin do tenant)
--   e `imoveis_super_admin_all` (super_admin). Ou seja, o DELETE direto na tabela fica restrito
--   a esses dois papéis.
--
-- Parte 2 — função excluir_imovel_se_sem_locacao.
--   Passa a SECURITY DEFINER com search_path fixo, para enxergar TODOS os contratos do imóvel
--   (inclusive os que a RLS de leitura de `contratos` esconderia do chamador). Por isso a
--   autorização é feita ANTES de qualquer leitura de contrato, dentro da própria função:
--   - auth.uid() precisa existir;
--   - o imóvel precisa existir (senão P0002);
--   - o chamador precisa ser super_admin OU (admin do tenant do imóvel E membro desse tenant),
--     senão 42501. Super_admin é papel de plataforma (mesmo critério de imoveis_super_admin_all).
--   FOR UPDATE no imóvel e a regra de status (só cancelado/encerrado são definitivos) são mantidos.

-- ---------------------------------------------------------------
-- 1. RLS: corretor não pode mais apagar imóvel
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS imoveis_broker_write ON public.imoveis;
DROP POLICY IF EXISTS imoveis_broker_insert ON public.imoveis;
DROP POLICY IF EXISTS imoveis_broker_update ON public.imoveis;

CREATE POLICY imoveis_broker_insert ON public.imoveis
  FOR INSERT TO authenticated
  WITH CHECK (public.is_member_of_tenant(auth.uid(), tenant_id));

CREATE POLICY imoveis_broker_update ON public.imoveis
  FOR UPDATE TO authenticated
  USING (public.is_member_of_tenant(auth.uid(), tenant_id))
  WITH CHECK (public.is_member_of_tenant(auth.uid(), tenant_id));

-- ---------------------------------------------------------------
-- 2. Função de exclusão: autoriza primeiro, depois lê contratos com SECURITY DEFINER
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.excluir_imovel_se_sem_locacao(p_imovel_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- Status definitivamente encerrados. Tudo fora desta lista bloqueia a exclusão.
  v_encerrados CONSTANT text[] := ARRAY['cancelado', 'encerrado'];
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_vinculos jsonb;
  v_numeros jsonb;
  v_apagados integer;
BEGIN
  -- (0) Autorização antes de qualquer leitura de contrato.
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida' USING ERRCODE = '42501';
  END IF;

  -- Único dado lido antes da autorização: o tenant do imóvel, para saber contra qual tenant
  -- autorizar. Sem trava aqui; a trava vem no passo (2).
  SELECT i.tenant_id INTO v_tenant FROM public.imoveis i WHERE i.id = p_imovel_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Imóvel não encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR EXISTS (
      -- Admin do tenant do imóvel. Exige tenant_id exato (has_role_in_tenant aceitaria papel global).
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = v_uid AND ur.tenant_id = v_tenant AND ur.role = 'admin'::public.app_role
    )
  ) THEN
    RAISE EXCEPTION 'Sem permissão para excluir este imóvel' USING ERRCODE = '42501';
  END IF;

  -- (1) Trava a linha do imóvel. Um contrato inserido em paralelo espera este lock.
  --     Se o imóvel mudou de tenant ou sumiu entre (0) e aqui, não há linha equivalente.
  PERFORM 1 FROM public.imoveis i
    WHERE i.id = p_imovel_id AND i.tenant_id = v_tenant
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Imóvel não encontrado' USING ERRCODE = 'P0002';
  END IF;

  -- (2) Contratos não encerrados vinculados ao imóvel, em TODO o banco para este imóvel
  --     (sem filtro de RLS de leitura). Status NULL também bloqueia (fail-closed).
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object('id', c.id, 'numero', c.numero, 'tipo', c.tipo, 'status', c.status)
        ORDER BY c.numero NULLS LAST, c.id
      ),
      '[]'::jsonb
    ),
    COALESCE(
      jsonb_agg(
        COALESCE(NULLIF(btrim(c.numero), ''), 'sem número (' || left(c.id::text, 8) || ')')
        ORDER BY c.numero NULLS LAST, c.id
      ),
      '[]'::jsonb
    )
  INTO v_vinculos, v_numeros
  FROM public.contratos c
  WHERE c.imovel_id = p_imovel_id
    -- `status` é enum (contrato_status): comparar como texto, senão o '' do COALESCE falha no cast.
    AND COALESCE(c.status::text, '') <> ALL (v_encerrados);

  IF jsonb_array_length(v_numeros) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'contratos', v_numeros, 'vinculos', v_vinculos);
  END IF;

  -- (3) Exclusão na mesma transação que a checagem e o lock.
  DELETE FROM public.imoveis WHERE id = p_imovel_id;
  GET DIAGNOSTICS v_apagados = ROW_COUNT;
  IF v_apagados = 0 THEN
    RAISE EXCEPTION 'Não foi possível excluir o imóvel' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_imovel_se_sem_locacao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_imovel_se_sem_locacao(uuid) TO authenticated, service_role;
