-- Teste de RLS e limites da Fase 1 (proprietário PF). Tudo roda numa transação revertida:
-- o RAISE EXCEPTION final devolve o relatório e desfaz todos os dados fictícios.
BEGIN;
CREATE TEMP TABLE t_res (seq serial, line text);
DO $t$
DECLARE
  t0 uuid := public.tenant0_id();
  uA uuid; uB uuid; uC uuid;
  iA1 uuid := gen_random_uuid(); iA2 uuid := gen_random_uuid(); iARasc uuid := gen_random_uuid();
  iB1 uuid := gen_random_uuid(); iPF uuid := gen_random_uuid();
  tv uuid := gen_random_uuid();
  res text := '';
  n int;
  v text;
  ok boolean;
BEGIN
  -- Usuários existentes são usados como sujeitos de teste; tudo é revertido no final.
  SELECT id INTO uA FROM public.profiles WHERE tipo_usuario IS NULL LIMIT 1;
  SELECT id INTO uB FROM public.profiles WHERE tipo_usuario = 'imobiliaria' LIMIT 1;
  SELECT id INTO uC FROM public.profiles WHERE tipo_usuario = 'cliente' LIMIT 1;
  res := res || format('setup: A=%s B=%s C=%s t0=%s'||E'\n', uA, uB, uC, t0);

  -- Fixtures como postgres (bypass RLS). system_op permite mudar tipo_usuario para/de proprietario.
  PERFORM set_config('app.system_op', 'true', true);
  UPDATE public.profiles SET tipo_usuario = 'proprietario' WHERE id IN (uA, uB);
  PERFORM set_config('app.system_op', '', true);

  INSERT INTO public.imoveis (id, tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status, publicado_em)
  VALUES (iA1, t0, 'test-a1-'||iA1, 'A1 aprovado', true, 'ativo', 'proprietario', uA, 'aprovado', now());
  INSERT INTO public.imoveis (id, tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status, publicado_em)
  VALUES (iA2, t0, 'test-a2-'||iA2, 'A2 em analise', true, 'ativo', 'proprietario', uA, 'em_analise', now());
  INSERT INTO public.imoveis (id, tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status)
  VALUES (iARasc, t0, 'test-arasc-'||iARasc, 'A rascunho', false, 'rascunho', 'proprietario', uA, 'rascunho');
  INSERT INTO public.imoveis (id, tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status)
  VALUES (iB1, t0, 'test-b1-'||iB1, 'B rascunho', false, 'rascunho', 'proprietario', uB, 'rascunho');
  res := res || 'fixtures: OK (2 publicados de A, 1 rascunho de A, 1 rascunho de B)'||E'\n';

  -- T: 3o publicado falha (INSERT)
  BEGIN
    INSERT INTO public.imoveis (tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status)
    VALUES (t0, 'test-a3-'||gen_random_uuid(), 'A3', true, 'ativo', 'proprietario', uA, 'em_analise');
    res := res || 'FAIL T3o-publicado-insert: nao bloqueou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T3o-publicado-insert: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;

  -- T: publicar por UPDATE respeita limite
  BEGIN
    UPDATE public.imoveis SET publicado = true, status = 'ativo', moderacao_status = 'em_analise' WHERE id = iARasc;
    res := res || 'FAIL T-update-publica: nao bloqueou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T-update-publica: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;

  -- T: rascunho nao conta: rascunho de A ja existe e nao bloqueou o limite; inserir 2o rascunho ok
  BEGIN
    INSERT INTO public.imoveis (tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status)
    VALUES (t0, 'test-arasc2-'||gen_random_uuid(), 'A rascunho 2', false, 'rascunho', 'proprietario', uA, 'rascunho');
    res := res || 'PASS T-rascunho-nao-conta: 2o rascunho aceito com 2 publicados'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'FAIL T-rascunho-nao-conta: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;

  -- T: teto de rascunhos (max_rascunhos = 0 => qualquer novo rascunho falha)
  UPDATE public.proprietario_config SET max_rascunhos = 0 WHERE id;
  BEGIN
    INSERT INTO public.imoveis (tenant_id, slug, titulo, publicado, status, origem, proprietario_user_id, moderacao_status)
    VALUES (t0, 'test-rlim-'||gen_random_uuid(), 'R', false, 'rascunho', 'proprietario', uA, 'rascunho');
    res := res || 'FAIL T-teto-rascunhos: nao bloqueou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T-teto-rascunhos: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;
  UPDATE public.proprietario_config SET max_rascunhos = 5 WHERE id;

  -- T: consistencia origem/moderacao (proprietario sem dono => falha)
  BEGIN
    INSERT INTO public.imoveis (tenant_id, slug, titulo, origem, moderacao_status)
    VALUES (t0, 'test-sem-dono-'||gen_random_uuid(), 'X', 'proprietario', 'rascunho');
    res := res || 'FAIL T-consistencia-dono: nao bloqueou'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T-consistencia-dono: '||SQLSTATE||E'\n';
  END;

  -- T: isencao do limite de plano para origem=proprietario (plano pro com limite 0)
  UPDATE public.plans SET limites = jsonb_set(limites, '{imoveis}', '0'::jsonb) WHERE slug = 'pro';
  BEGIN
    INSERT INTO public.imoveis (id, tenant_id, slug, titulo, origem, proprietario_user_id, moderacao_status)
    VALUES (iPF, t0, 'test-pf-'||iPF, 'PF isento', 'proprietario', uA, 'rascunho');
    res := res || 'PASS T-isencao-plano-proprietario: insert PF aceito com limite do plano 0'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'FAIL T-isencao-plano-proprietario: '||SQLSTATE||' '||SQLERRM||E'\n';
  END;
  BEGIN
    INSERT INTO public.imoveis (tenant_id, slug, titulo, origem)
    VALUES (t0, 'test-tenant-'||gen_random_uuid(), 'T', 'tenant');
    res := res || 'FAIL T-plano-tenant-continua: imovel de tenant nao bloqueado'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS T-plano-tenant-continua: '||SQLERRM||E'\n';
  END;

  -- ===== RLS como authenticated (dono A) =====
  SET ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uA::text, 'role', 'authenticated')::text, false);
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iA1;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' A ve proprio aprovado (n='||n||')'||E'\n';
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iA2;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' A ve proprio em_analise (n='||n||')'||E'\n';
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iB1;
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' A NAO ve imovel de B (n='||n||')'||E'\n';
  BEGIN
    UPDATE public.imoveis SET titulo = 'hack' WHERE id = iA1;
    SELECT titulo INTO v FROM public.imoveis WHERE id = iA1;
    res := res || CASE WHEN v = 'A1 aprovado' THEN 'PASS' ELSE 'FAIL' END || ' dono nao consegue UPDATE direto (titulo='||v||')'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS dono UPDATE direto bloqueado: '||SQLSTATE||E'\n';
  END;
  BEGIN
    INSERT INTO public.imoveis (tenant_id, slug, titulo, origem, proprietario_user_id, moderacao_status)
    VALUES (t0, 'test-direto-'||gen_random_uuid(), 'D', 'proprietario', uA, 'rascunho');
    res := res || 'FAIL dono INSERT direto: aceito'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS dono INSERT direto bloqueado: '||SQLSTATE||E'\n';
  END;
  -- condicoes / aceites / perfil como dono
  SELECT count(*) INTO n FROM public.proprietarios_perfil; -- sem linhas ainda: 0
  res := res || 'info: proprietarios_perfil visiveis a A sem linha de fixture = '||n||E'\n';

  -- ===== RLS como authenticated (B) =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uB::text, 'role', 'authenticated')::text, false);
  SELECT count(*) INTO n FROM public.imoveis WHERE id IN (iA2, iARasc);
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' B NAO ve em_analise/rascunho de A (n='||n||')'||E'\n';
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iA1;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' B ve aprovado de A pela policy publica (n='||n||')'||E'\n';
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iB1;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' B ve proprio rascunho (n='||n||')'||E'\n';

  -- ===== anon =====
  PERFORM set_config('request.jwt.claims', '', false);
  RESET ROLE;
  SET ROLE anon;
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iA1;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' anon ve aprovado (controle positivo, n='||n||')'||E'\n';
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iA2;
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' anon NAO le em_analise (n='||n||')'||E'\n';
  SELECT count(*) INTO n FROM public.imoveis WHERE id = iARasc;
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' anon NAO le rascunho (n='||n||')'||E'\n';
  BEGIN
    PERFORM public.tenant0_id();
    res := res || 'FAIL anon chama tenant0_id'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS anon nao chama tenant0_id: '||SQLSTATE||E'\n';
  END;
  RESET ROLE;

  -- ===== profiles: transicao de tipo_usuario por UPDATE direto =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uC::text, 'role', 'authenticated')::text, false);
  SET ROLE authenticated;
  BEGIN
    UPDATE public.profiles SET tipo_usuario = 'proprietario' WHERE id = uC;
    RESET ROLE;
    SELECT tipo_usuario INTO v FROM public.profiles WHERE id = uC;
    res := res || CASE WHEN v = 'cliente' THEN 'PASS' ELSE 'FAIL' END || ' cliente nao vira proprietario por UPDATE (tipo='||coalesce(v,'null')||')'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS cliente->proprietario bloqueado: '||SQLERRM||E'\n';
  END;
  SET ROLE authenticated;
  BEGIN
    UPDATE public.profiles SET tipo_usuario = 'corretor' WHERE id = uC;
    RESET ROLE;
    SELECT tipo_usuario INTO v FROM public.profiles WHERE id = uC;
    res := res || CASE WHEN v = 'corretor' THEN 'PASS' ELSE 'FAIL' END || ' transicao cliente->corretor continua (tipo='||coalesce(v,'null')||')'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'FAIL cliente->corretor bloqueado: '||SQLERRM||E'\n';
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uA::text, 'role', 'authenticated')::text, false);
  SET ROLE authenticated;
  BEGIN
    UPDATE public.profiles SET tipo_usuario = 'cliente' WHERE id = uA;
    RESET ROLE;
    SELECT tipo_usuario INTO v FROM public.profiles WHERE id = uA;
    res := res || CASE WHEN v = 'proprietario' THEN 'PASS' ELSE 'FAIL' END || ' proprietario nao sai por UPDATE (tipo='||coalesce(v,'null')||')'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS proprietario->cliente bloqueado: '||SQLERRM||E'\n';
  END;
  PERFORM set_config('request.jwt.claims', '', false);

  -- ===== termos / aceites (imutabilidade) =====
  INSERT INTO public.termos_versoes (id, tipo, versao, hash_texto) VALUES (tv, 'proprietario', 1, 'hash-teste');
  INSERT INTO public.aceites_termos (user_id, imovel_id, termo_versao_id, ip, user_agent, hash)
  VALUES (uA, iA1, tv, '127.0.0.1', 'teste', 'h');
  BEGIN
    UPDATE public.aceites_termos SET hash = 'x' WHERE termo_versao_id = tv;
    res := res || 'FAIL aceite UPDATE aceito'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS aceite UPDATE bloqueado: '||SQLSTATE||E'\n';
  END;
  BEGIN
    DELETE FROM public.aceites_termos WHERE termo_versao_id = tv;
    res := res || 'FAIL aceite DELETE aceito'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS aceite DELETE bloqueado: '||SQLSTATE||E'\n';
  END;
  BEGIN
    TRUNCATE public.aceites_termos;
    res := res || 'FAIL aceite TRUNCATE aceito'||E'\n';
  EXCEPTION WHEN others THEN
    res := res || 'PASS aceite TRUNCATE bloqueado: '||SQLSTATE||E'\n';
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uA::text, 'role', 'authenticated')::text, false);
  SET ROLE authenticated;
  SELECT count(*) INTO n FROM public.aceites_termos;
  RESET ROLE;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' dono ve proprio aceite (n='||n||')'||E'\n';
  BEGIN
    SET ROLE authenticated;
    INSERT INTO public.aceites_termos (user_id, termo_versao_id) VALUES (uA, tv);
    RESET ROLE;
    res := res || 'FAIL aceite INSERT direto por authenticated aceito'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS aceite INSERT direto bloqueado: '||SQLSTATE||E'\n';
  END;
  PERFORM set_config('request.jwt.claims', '', false);

  -- ===== proprietarios_perfil, condicoes e denuncias =====
  INSERT INTO public.proprietarios_perfil (user_id, cpf_hash, cpf_cifrado) VALUES (uA, 'hash-cpf-teste', 'cifrado-teste');
  INSERT INTO public.condicoes_comerciais_imovel (imovel_id, pct_primeiro_aluguel, pct_admin_aluguel, pct_venda)
  VALUES (iA1, 100, 10, 6);
  INSERT INTO public.denuncias_imovel (imovel_id, motivo) VALUES (iA1, 'teste');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', uA::text, 'role', 'authenticated')::text, false);
  SET ROLE authenticated;
  SELECT count(*) INTO n FROM public.proprietarios_perfil;
  RESET ROLE;
  res := res || CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' dono ve proprio perfil (n='||n||')'||E'\n';
  SET ROLE authenticated;
  BEGIN
    INSERT INTO public.proprietarios_perfil (user_id, cpf_hash, cpf_cifrado) VALUES (uB, 'h2', 'c2');
    RESET ROLE;
    res := res || 'FAIL perfil INSERT direto aceito'||E'\n';
  EXCEPTION WHEN others THEN
    RESET ROLE;
    res := res || 'PASS perfil INSERT direto bloqueado: '||SQLSTATE||E'\n';
  END;
  SELECT count(*) INTO n FROM public.condicoes_comerciais_imovel; -- como authenticated A
  RESET ROLE;
  res := res || 'info: condicoes visiveis a A = '||n||E'\n';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uB::text, 'role', 'authenticated')::text, false);
  SET ROLE authenticated;
  SELECT count(*) INTO n FROM public.condicoes_comerciais_imovel WHERE imovel_id = iA1;
  RESET ROLE;
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' B NAO ve condicoes de A (n='||n||')'||E'\n';
  SET ROLE authenticated;
  SELECT count(*) INTO n FROM public.denuncias_imovel;
  RESET ROLE;
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' nao-admin NAO ve denuncias (n='||n||')'||E'\n';
  PERFORM set_config('request.jwt.claims', '', false);
  SET ROLE anon;
  SELECT count(*) INTO n FROM public.aceites_termos;
  RESET ROLE;
  res := res || CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' anon NAO le aceites (n='||n||')'||E'\n';

  -- Tenant0 resolve pelo slug
  SELECT (public.tenant0_id() = (SELECT id FROM public.tenants WHERE slug = 'imob365')) INTO ok;
  res := res || CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END || ' tenant0_id resolve slug imob365'||E'\n';
  INSERT INTO t_res (line) SELECT unnest(string_to_array(coalesce(res,'<<res NULL>>'), E'\n'));
END;
$t$;
SELECT line FROM t_res ORDER BY seq;
ROLLBACK;
