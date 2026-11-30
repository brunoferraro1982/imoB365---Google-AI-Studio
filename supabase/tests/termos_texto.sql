-- Teste dos termos versionados com texto (termos_vigentes + aceite). Tudo roda numa
-- transação: o RAISE EXCEPTION final devolve o relatório e desfaz todos os dados fictícios.
-- Executar só no DEV: npx supabase db query --remote --yes -f <este arquivo>
DO $t$
DECLARE
  uA uuid;
  v_jwt_a text;
  res text := '';
  v_ok boolean;
  v_txt text;
  v_hash text;
  v_versao int;
  v_aceite_id uuid;
  v_hash_aceite text;
  v_tv1 uuid;
  v_antigo uuid;
  v_n int;
BEGIN
  SELECT p.id INTO uA FROM public.profiles p JOIN auth.users u ON u.id = p.id
   WHERE u.email_confirmed_at IS NOT NULL AND p.tipo_usuario = 'cliente' LIMIT 1;
  IF uA IS NULL THEN
    RAISE EXCEPTION 'sem usuario de teste (cliente com e-mail confirmado)';
  END IF;

  -- T1: termos_vigentes devolve a v2 (proprietario) com texto e hash consistentes
  SELECT versao, texto, hash_texto INTO v_versao, v_txt, v_hash
    FROM public.termos_vigentes('proprietario');
  v_ok := v_versao = 2 AND v_txt IS NOT NULL
          AND left(v_txt, 40) LIKE 'VERSÃO DE HOMOLOGAÇÃO%'
          AND encode(sha256(convert_to(v_txt, 'UTF8')), 'hex') = v_hash;
  res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T1 termos_vigentes(proprietario) = v2 com texto e hash conferentes'||E'\n';

  -- T2: termos_vigentes('imovel') devolve a v2 do imóvel
  SELECT versao, texto INTO v_versao, v_txt FROM public.termos_vigentes('imovel');
  v_ok := v_versao = 2 AND v_txt LIKE '%ACEITE DO IMÓVEL%';
  res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T2 termos_vigentes(imovel) = v2'||E'\n';

  -- T3: tipo inválido é rejeitado
  BEGIN
    PERFORM public.termos_vigentes('xyz');
    res := res || 'FAIL T3 tipo inválido aceito'||E'\n';
  EXCEPTION WHEN invalid_parameter_value THEN
    res := res || 'PASS T3 tipo inválido rejeitado'||E'\n';
  END;

  -- T4: anon consegue chamar a RPC (é pública)
  BEGIN
    SET LOCAL ROLE anon;
    SELECT versao INTO v_versao FROM public.termos_vigentes('proprietario');
    RESET ROLE;
    res := res || CASE WHEN v_versao = 2 THEN 'PASS' ELSE 'FAIL' END || ' T4 anon lê termos_vigentes'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T4 anon: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;

  -- T5: aceite antigo (v1) continua no histórico com o hash da v1
  SELECT id INTO v_tv1 FROM public.termos_versoes WHERE tipo = 'proprietario' AND versao = 1;
  INSERT INTO public.aceites_termos (user_id, termo_versao_id, hash)
  VALUES (uA, v_tv1, 'a2d19d2f75bc013631c715fa9bcf63dc2781beaa0e6baed4229fe755728981bf')
  RETURNING id INTO v_antigo;
  SELECT count(*) INTO v_n FROM public.aceites_termos a
   JOIN public.termos_versoes tv ON tv.id = a.termo_versao_id
   WHERE a.id = v_antigo AND tv.versao = 1 AND a.hash = tv.hash_texto;
  res := res || CASE WHEN v_n = 1 THEN 'PASS' ELSE 'FAIL' END || ' T5 aceite histórico v1 preservado com hash original'||E'\n';

  -- T6: registrar_aceite_termos aceita a versão vigente (v2) para o usuário autenticado
  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.profiles SET tipo_usuario = 'proprietario' WHERE id = uA;
  PERFORM set_config('app.system_op', '', true);
  v_jwt_a := json_build_object('sub', uA, 'role', 'authenticated', 'email', 'a@teste.invalid')::text;
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
    v_aceite_id := public.registrar_aceite_termos('proprietario', 2, NULL, NULL, 'teste');
    RESET ROLE;
    SELECT a.hash INTO v_hash_aceite FROM public.aceites_termos a WHERE a.id = v_aceite_id;
    SELECT hash_texto INTO v_hash FROM public.termos_versoes WHERE tipo = 'proprietario' AND versao = 2;
    v_ok := v_hash_aceite = v_hash;
    res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T6 registrar_aceite_termos(v2) grava hash da v2'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T6 registrar_aceite_termos: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;

  RAISE EXCEPTION E'RELATORIO TERMOS (rollback)\n%', res;
END
$t$;
