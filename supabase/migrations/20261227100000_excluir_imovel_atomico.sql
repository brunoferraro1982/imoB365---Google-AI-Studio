-- Exclusão atômica de imóvel sem locação não encerrada.
--
-- Antes: a server function checava os contratos e DEPOIS apagava o imóvel, em dois passos.
-- Um contrato criado entre os dois passos ficava com imovel_id = NULL (FK ON DELETE SET NULL).
--
-- Agora: verificação e exclusão acontecem na MESMA transação desta função.
-- - SELECT ... FOR UPDATE trava a linha do imóvel. Inserir um contrato que referencia o imóvel
--   exige FOR KEY SHARE na linha, que conflita com FOR UPDATE: a janela fecha.
-- - SECURITY INVOKER: roda com o JWT do usuário e com a RLS. Não há bypass.
--
-- Regra de bloqueio (espelha src/lib/imovelExclusao.ts, STATUS_CONTRATO_ENCERRADO_DEFINITIVO):
--   só `cancelado` e `encerrado` são definitivos. Qualquer outro status bloqueia, inclusive
--   `rascunho`, `ativo` e `rescindido`. Se a lista TS mudar, esta função deve mudar junto.

CREATE OR REPLACE FUNCTION public.excluir_imovel_se_sem_locacao(p_imovel_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  -- Status definitivamente encerrados. Tudo fora desta lista bloqueia a exclusão.
  v_encerrados CONSTANT text[] := ARRAY['cancelado', 'encerrado'];
  v_vinculos jsonb;
  v_numeros jsonb;
  v_apagados integer;
BEGIN
  -- (1) Trava a linha do imóvel. Se não existir ou a RLS esconder, não há linha.
  PERFORM 1 FROM public.imoveis WHERE id = p_imovel_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Imóvel não encontrado' USING ERRCODE = 'P0002';
  END IF;

  -- (2) Contratos não encerrados vinculados ao imóvel. Status NULL também bloqueia (fail-closed).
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
    -- `contratos` traz os identificadores. `vinculos` traz tipo/status para a mensagem da UI.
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
