-- Teste das RPCs de publicação do proprietário PF (Fase 2). Tudo roda numa transação:
-- o RAISE EXCEPTION final devolve o relatório e desfaz todos os dados fictícios.
-- Executar só no DEV: npx supabase db query --remote --yes -f <este arquivo>
DO $t$
DECLARE
  t0 uuid := public.tenant0_id();
  uA uuid; uB uuid;
  v_jwt_a text;
  v_jwt_b text;
  res text := '';
  v_id uuid; v_id2 uuid; v_id3 uuid; v_x1 uuid;
  v_tv uuid; v_tv_versao int := 900000 + floor(random() * 90000)::int;
  v_ok boolean;
  v_n int;
  v_mod text; v_pub boolean; v_st text; v_tenant uuid; v_origem text; v_titulo text;
  v_cond int;
BEGIN
  -- Usuários de teste: contas com e-mail confirmado (revertidas no final).
  -- Donos de teste: um 'cliente' (A) e um 'corretor' (B), ambos com e-mail confirmado.
  -- Evita super_admin/admin do Tenant 0, que teriam UPDATE por RLS e mascarariam o teste.
  SELECT p.id INTO uA FROM public.profiles p JOIN auth.users u ON u.id = p.id
   WHERE u.email_confirmed_at IS NOT NULL AND p.tipo_usuario = 'cliente' LIMIT 1;
  SELECT p.id INTO uB FROM public.profiles p JOIN auth.users u ON u.id = p.id
   WHERE u.email_confirmed_at IS NOT NULL AND p.tipo_usuario = 'corretor' LIMIT 1;
  res := res || format('setup: A=%s B=%s t0=%s'||E'\n', uA, uB, t0);

  -- Fixtures como postgres. Perfis passam a 'proprietario' via system_op (revertido no fim).
  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.profiles SET tipo_usuario = 'proprietario' WHERE id IN (uA, uB);
  PERFORM set_config('app.system_op', '', true);

  INSERT INTO public.termos_versoes (tipo, versao, hash_texto, vigente_desde)
  VALUES ('imovel', v_tv_versao, 'hash-teste-' || v_tv_versao, now() - interval '1 day')
  RETURNING id INTO v_tv;

  v_jwt_a := json_build_object('sub', uA, 'role', 'authenticated', 'email', 'a@teste.invalid')::text;
  v_jwt_b := json_build_object('sub', uB, 'role', 'authenticated', 'email', 'b@teste.invalid')::text;

  -- T1: dono cria rascunho pela RPC (como authenticated)
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  BEGIN
    v_id := public.proprietario_salvar_rascunho(NULL, jsonb_build_object(
      'titulo', 'Casa teste A', 'tipo', 'casa', 'finalidade', 'venda', 'preco', 500000,
      'cep', '01310-100', 'uf', 'sp', 'quartos', 3));
    RESET ROLE;
    SELECT status, publicado, moderacao_status, tenant_id, origem, titulo
      INTO v_st, v_pub, v_mod, v_tenant, v_origem, v_titulo FROM public.imoveis WHERE id = v_id;
    v_ok := v_mod = 'rascunho' AND v_pub = false AND v_tenant = t0 AND v_origem = 'proprietario' AND v_st = 'rascunho';
    res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T1 dono cria rascunho (tenant0, origem, rascunho, publicado=false)'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T1 dono cria rascunho: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;

  -- T2: não-dono (B) não altera rascunho de A
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_b, true);
  PERFORM set_config('request.jwt.claim.sub', uB::text, true);
  BEGIN
    PERFORM public.proprietario_salvar_rascunho(v_id, jsonb_build_object('titulo', 'hack'));
    RESET ROLE;
    res := res || 'FAIL T2 nao-dono alterou rascunho'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS T2 nao-dono bloqueado: '||SQLERRM||E'\n';
  END;
  -- T2b: não-dono (B) não cria em nome de outro: o dono gravado é sempre quem chama
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_b, true);
  PERFORM set_config('request.jwt.claim.sub', uB::text, true);
  BEGIN
    v_id2 := public.proprietario_salvar_rascunho(NULL, jsonb_build_object('titulo', 'B novo'));
    RESET ROLE;
    SELECT proprietario_user_id INTO v_id3 FROM public.imoveis WHERE id = v_id2;
    res := res || CASE WHEN v_id3 = uB THEN 'PASS' ELSE 'FAIL' END || ' T2b criacao grava o proprio uid, nunca outro'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T2b: '||SQLERRM||E'\n';
  END;
  -- Volta para A
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);

  -- T3: campos proibidos são ignorados
  BEGIN
    PERFORM public.proprietario_salvar_rascunho(v_id, jsonb_build_object(
      'status', 'ativo', 'publicado', true, 'tenant_id', gen_random_uuid()::text,
      'moderacao_status', 'aprovado', 'origem', 'tenant', 'comissao_percentual', 99,
      'titulo', 'Casa teste A editada'));
    RESET ROLE;
    SELECT status, publicado, moderacao_status, tenant_id, origem, titulo
      INTO v_st, v_pub, v_mod, v_tenant, v_origem, v_titulo FROM public.imoveis WHERE id = v_id;
    v_ok := v_st = 'rascunho' AND v_pub = false AND v_mod = 'rascunho' AND v_tenant = t0
            AND v_origem = 'proprietario' AND v_titulo = 'Casa teste A editada';
    res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T3 campos proibidos ignorados, campo permitido aplicado'||E'\n';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T3: '||SQLERRM||E'\n';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  END;

  -- T4a: envio sem cadastro (CPF) falha
  BEGIN
    PERFORM public.proprietario_enviar_para_analise(v_id, v_tv);
    res := res || 'FAIL T4a envio sem CPF passou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T4a envio sem CPF bloqueado: '||SQLERRM||E'\n';
  END;

  -- Cadastro de CPF (fixture como postgres)
  RESET ROLE;
  INSERT INTO public.proprietarios_perfil (user_id, cpf_hash, cpf_cifrado)
  VALUES (uA, 'hash-teste-'||uA::text, 'cifrado-teste') ON CONFLICT (user_id) DO NOTHING;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);

  -- T4b: envio sem aceite falha
  BEGIN
    PERFORM public.proprietario_enviar_para_analise(v_id, v_tv);
    res := res || 'FAIL T4b envio sem aceite passou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T4b envio sem aceite bloqueado: '||SQLERRM||E'\n';
  END;

  -- Aceite pela RPC (grava IP/UA dos headers; aqui simulados)
  PERFORM set_config('request.headers', '{"x-forwarded-for":"200.160.2.3, 10.0.0.1","user-agent":"teste-agente"}', true);
  BEGIN
    v_tv := public.proprietario_registrar_aceite_imovel(v_id);
    RESET ROLE;
    SELECT count(*) INTO v_n FROM public.aceites_termos
     WHERE user_id = uA AND imovel_id = v_id AND termo_versao_id = v_tv AND ip = '200.160.2.3'::inet AND user_agent = 'teste-agente';
    res := res || CASE WHEN v_n = 1 THEN 'PASS' ELSE 'FAIL' END || ' T4 aceite gravado com IP/UA dos headers'||E'\n';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T4 aceite: '||SQLERRM||E'\n';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  END;

  -- T4c: envio com cadastro + aceite grava condições e muda para em_analise
  BEGIN
    PERFORM public.proprietario_enviar_para_analise(v_id, v_tv);
    RESET ROLE;
    SELECT moderacao_status, publicado INTO v_mod, v_pub FROM public.imoveis WHERE id = v_id;
    SELECT count(*) INTO v_cond FROM public.condicoes_comerciais_imovel
     WHERE imovel_id = v_id AND pct_admin_aluguel = 10 AND pct_venda = 6 AND pct_primeiro_aluguel = 100;
    v_ok := v_mod = 'em_analise' AND v_pub = false AND v_cond = 1;
    res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T4c envio: em_analise, publicado=false, condicoes congeladas'||E'\n';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL T4c envio: '||SQLERRM||E'\n';
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config('request.jwt.claims', v_jwt_a, true);
    PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  END;

  -- T5: teto de 2 em análise/aprovados. Fixture: 1 anúncio extra de A em análise
  -- (com o da T4c, já são 2). Um terceiro envio deve falhar.
  RESET ROLE;
  INSERT INTO public.imoveis (tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status)
  VALUES (t0, 'test-x1-'||gen_random_uuid(), 'X1 em analise', false, 'ativo', 'proprietario', uA, 'em_analise')
  RETURNING id INTO v_x1;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  v_id2 := public.proprietario_salvar_rascunho(NULL, jsonb_build_object('titulo', 'Casa teste A 3'));
  PERFORM set_config('request.headers', '{"x-forwarded-for":"200.160.2.3"}', true);
  v_tv := public.proprietario_registrar_aceite_imovel(v_id2);
  BEGIN
    PERFORM public.proprietario_enviar_para_analise(v_id2, v_tv);
    res := res || 'FAIL T5 3o anuncio em analise passou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || CASE WHEN SQLSTATE = 'PR001' THEN 'PASS' ELSE 'FAIL' END || ' T5 3o em analise bloqueado ('||SQLSTATE||'): '||SQLERRM||E'\n';
  END;
  RESET ROLE;

  -- T6: UPDATE direto de moderacao/publicado pelo dono (RLS sem policy => 0 linhas)
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  BEGIN
    UPDATE public.imoveis SET moderacao_status = 'aprovado', publicado = true, status = 'ativo' WHERE id = v_id2;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_n := -1; -- bloqueado pelo trigger
  END;
  RESET ROLE;
  SELECT moderacao_status, publicado INTO v_mod, v_pub FROM public.imoveis WHERE id = v_id2;
  v_ok := v_n <> 1 AND v_mod = 'rascunho' AND v_pub = false;
  res := res || CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END || ' T6a UPDATE direto do dono nao altera moderacao/publicado (linhas='||v_n||', -1=bloqueado por excecao)'||E'\n';

  -- T6b: mesmo que o UPDATE alcance a linha (postgres, auth.uid()=dono), o trigger bloqueia
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  BEGIN
    UPDATE public.imoveis SET moderacao_status = 'aprovado' WHERE id = v_id2;
    res := res || 'FAIL T6b trigger nao bloqueou moderacao_status'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T6b trigger bloqueia moderacao_status pelo dono: '||SQLERRM||E'\n';
  END;
  BEGIN
    UPDATE public.imoveis SET publicado = true WHERE id = v_id2;
    res := res || 'FAIL T6c trigger nao bloqueou publicado=true'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T6c trigger bloqueia publicado=true pelo dono'||E'\n';
  END;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  -- T7: anon não chama as RPCs
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM public.proprietario_salvar_rascunho(NULL, '{}'::jsonb);
    RESET ROLE;
    res := res || 'FAIL T7 anon chamou RPC'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS T7 anon bloqueado: '||SQLERRM||E'\n';
  END;

  -- T8: edição de aprovado (sensível) volta a rascunho; não-sensível mantém aprovado.
  RESET ROLE;
  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.imoveis SET moderacao_status = 'aprovado', publicado = true, status = 'ativo' WHERE id = v_id;
  PERFORM set_config('app.system_op', '', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  PERFORM public.proprietario_salvar_rascunho(v_id, jsonb_build_object('descricao', 'so descricao'));
  RESET ROLE;
  SELECT moderacao_status, publicado INTO v_mod, v_pub FROM public.imoveis WHERE id = v_id;
  res := res || CASE WHEN v_mod = 'aprovado' AND v_pub = true THEN 'PASS' ELSE 'FAIL' END || ' T8a edicao nao-sensivel mantem aprovado'||E'\n';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  PERFORM public.proprietario_salvar_rascunho(v_id, jsonb_build_object('preco', 510000));
  RESET ROLE;
  SELECT moderacao_status, publicado, status INTO v_mod, v_pub, v_st FROM public.imoveis WHERE id = v_id;
  res := res || CASE WHEN v_mod = 'rascunho' AND v_pub = false AND v_st = 'rascunho' THEN 'PASS' ELSE 'FAIL' END || ' T8b edicao de preco em aprovado volta a rascunho (publicado=false)'||E'\n';

  -- T9: pausar despublica sem apagar
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_a, true);
  PERFORM set_config('request.jwt.claim.sub', uA::text, true);
  PERFORM public.proprietario_pausar(v_id);
  RESET ROLE;
  SELECT publicado, status, titulo INTO v_pub, v_st, v_titulo FROM public.imoveis WHERE id = v_id;
  res := res || CASE WHEN v_pub = false AND v_st = 'inativo' AND v_titulo IS NOT NULL THEN 'PASS' ELSE 'FAIL' END || ' T9 pausar: publicado=false, status=inativo, nada apagado'||E'\n';

  -- T10: não-dono não pausa
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', v_jwt_b, true);
  PERFORM set_config('request.jwt.claim.sub', uB::text, true);
  BEGIN
    PERFORM public.proprietario_pausar(v_x1);
    RESET ROLE;
    res := res || 'FAIL T10 nao-dono pausou'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS T10 nao-dono nao pausa: '||SQLERRM||E'\n';
  END;

  -- Relatório compacto (o CLI corta mensagens longas): resumo + linhas FAIL.
  RAISE EXCEPTION E'RESUMO PASS=% FAIL=%\n%',
    (SELECT count(*) FROM regexp_split_to_table(res, E'\n') l WHERE l LIKE 'PASS%'),
    (SELECT count(*) FROM regexp_split_to_table(res, E'\n') l WHERE l LIKE 'FAIL%'),
    coalesce((SELECT string_agg(l, E'\n') FROM regexp_split_to_table(res, E'\n') l WHERE l LIKE 'FAIL%' OR l LIKE 'setup%'), '(sem falhas)');
END
$t$;
