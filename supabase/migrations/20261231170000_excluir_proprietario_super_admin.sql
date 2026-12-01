-- Exclusão de imóvel de PROPRIETÁRIO PF (origem='proprietario') restrita a super_admin.
--
-- Achado (auditoria do perfil proprietário): a função excluir_imovel_se_sem_locacao é
-- SECURITY DEFINER, portanto ignora a RLS de DELETE. A versão vigente (20261228100000)
-- autorizava `admin` do tenant do imóvel sem olhar a origem. Como imóveis de proprietário
-- ficam no tenant 0 (imob365), um admin do tenant 0 podia chamar a RPC com o id de um
-- anúncio de proprietário e apagá-lo.
--
-- Decisão do dono: para origem='proprietario' só super_admin exclui. Para origem='tenant'
-- nada muda (admin do tenant e super_admin continuam excluindo, como antes).
--
-- Esta migração recria a função mantendo a lógica vigente: autorização antes de qualquer
-- leitura de contrato, FOR UPDATE no imóvel, regra de status (só cancelado/encerrado são
-- definitivos), retorno jsonb e grants. Acrescenta:
--   - checagem da origem (proprietario exige has_role(auth.uid(), 'super_admin'));
--   - reteste da origem SOB o lock (FOR UPDATE), para fechar a janela entre a leitura inicial
--     e a exclusão.
-- Pendência registrada (não incluída): o dono do anúncio excluir o próprio rascunho ou
-- rejeitado, se o plano permitir. Depende de decisão de produto/plano.
--
-- Idempotente: CREATE OR REPLACE. Aplicada manualmente (migrations nunca são automáticas).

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
  v_origem text;
  v_origem_lock text;
  v_super boolean;
  v_vinculos jsonb;
  v_numeros jsonb;
  v_apagados integer;
BEGIN
  -- (0) Autorização antes de qualquer leitura de contrato.
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida' USING ERRCODE = '42501';
  END IF;

  -- Único dado lido antes da autorização: tenant e origem do imóvel. Sem trava aqui;
  -- a trava vem no passo (1).
  SELECT i.tenant_id, i.origem INTO v_tenant, v_origem
    FROM public.imoveis i WHERE i.id = p_imovel_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Imóvel não encontrado' USING ERRCODE = 'P0002';
  END IF;

  v_super := public.has_role(v_uid, 'super_admin'::public.app_role);

  -- Imóvel de proprietário: somente super_admin (admin do tenant não exclui).
  IF v_origem = 'proprietario' AND NOT v_super THEN
    RAISE EXCEPTION 'Sem permissão para excluir este imóvel' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    v_super
    OR EXISTS (
      -- Admin do tenant do imóvel. Exige tenant_id exato (has_role_in_tenant aceitaria papel global).
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = v_uid AND ur.tenant_id = v_tenant AND ur.role = 'admin'::public.app_role
    )
  ) THEN
    RAISE EXCEPTION 'Sem permissão para excluir este imóvel' USING ERRCODE = '42501';
  END IF;

  -- (1) Trava a linha do imóvel. Um contrato inserido em paralelo espera este lock.
  --     Reteste da origem sob o lock: a origem não pode ter mudado entre (0) e aqui.
  SELECT i.origem INTO v_origem_lock
    FROM public.imoveis i
    WHERE i.id = p_imovel_id AND i.tenant_id = v_tenant
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Imóvel não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_origem_lock = 'proprietario' AND NOT v_super THEN
    RAISE EXCEPTION 'Sem permissão para excluir este imóvel' USING ERRCODE = '42501';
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
