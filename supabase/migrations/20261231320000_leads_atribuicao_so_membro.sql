-- Atribuição de leads só por membros do tenant do próprio lead.
--
-- Achado da auditoria DBRE: assign_lead_round_robin(_tenant_id) e
-- compute_lead_matches(_lead_id) são SECURITY DEFINER e não checavam quem chama.
-- Qualquer conta logada conseguia atribuir/recalcular leads de outra imobiliária.
--
-- Regra aplicada:
--   * Chamada via PostgREST (request.jwt.claims presente) com role diferente de
--     service_role: auth.uid() precisa ser membro do tenant (is_member_of_tenant).
--   * Chamada sem requisição PostgREST (SQL como postgres, cron, trigger) ou com
--     role service_role: confiável, sem checagem.
--
-- O formulário público (public_create_lead, public_create_tenant_lead,
-- public_solicitar_visita) roda como anon mas atribui o corretor automaticamente.
-- Por isso o miolo do round-robin foi movido para _assign_lead_round_robin_interno
-- (sem checagem, sem EXECUTE para nenhum role de API); as três funções públicas
-- passam a chamar o miolo. assign_lead_round_robin continua existindo, com a checagem,
-- para o caminho autenticado de src/lib/leads.functions.ts (criarLeadManual).

-- 1) Helper de checagem ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public._exige_membro_tenant(_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  _claims text;
  _role   text;
BEGIN
  _claims := nullif(current_setting('request.jwt.claims', true), '');
  -- Sem requisição PostgREST (postgres/cron/trigger) = chamada interna confiável.
  IF _claims IS NULL THEN
    RETURN;
  END IF;

  _role := coalesce(nullif(_claims::jsonb ->> 'role', ''), '');
  IF _role = 'service_role' THEN
    RETURN;
  END IF;

  IF auth.uid() IS NULL OR NOT public.is_member_of_tenant(auth.uid(), _tenant_id) THEN
    RAISE EXCEPTION 'Você não tem permissão para atribuir este lead.';
  END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public._exige_membro_tenant(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- 2) Miolo do round-robin (sem checagem; só chamado por funções DEFINER) ----------
CREATE OR REPLACE FUNCTION public._assign_lead_round_robin_interno(_tenant_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  _last uuid;
  _next uuid;
  _enabled boolean;
begin
  insert into public.tenant_lead_settings(tenant_id)
    values (_tenant_id) on conflict (tenant_id) do nothing;

  select last_assigned_corretor_id, round_robin_enabled
    into _last, _enabled
    from public.tenant_lead_settings
    where tenant_id = _tenant_id;

  if coalesce(_enabled, true) = false then
    return null;
  end if;

  -- próximo corretor ativo após _last (ordem por created_at, id)
  select id into _next
  from public.corretores
  where tenant_id = _tenant_id and ativo = true
    and (_last is null
         or (created_at, id) > (
           select created_at, id from public.corretores where id = _last
         ))
  order by created_at, id
  limit 1;

  if _next is null then
    -- volta para o primeiro
    select id into _next
    from public.corretores
    where tenant_id = _tenant_id and ativo = true
    order by created_at, id
    limit 1;
  end if;

  if _next is not null then
    update public.tenant_lead_settings
      set last_assigned_corretor_id = _next, updated_at = now()
      where tenant_id = _tenant_id;
  end if;

  return _next;
end;
$function$;

REVOKE EXECUTE ON FUNCTION public._assign_lead_round_robin_interno(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- 3) Entrada pública/autenticada, com checagem de membro --------------------------
CREATE OR REPLACE FUNCTION public.assign_lead_round_robin(_tenant_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  perform public._exige_membro_tenant(_tenant_id);
  return public._assign_lead_round_robin_interno(_tenant_id);
end;
$function$;

-- 4) compute_lead_matches: checa o tenant do lead -------------------------------
CREATE OR REPLACE FUNCTION public.compute_lead_matches(_lead_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  p RECORD;
  cnt integer := 0;
  _lead_tenant uuid;
BEGIN
  SELECT tenant_id INTO _lead_tenant FROM public.leads WHERE id = _lead_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  PERFORM public._exige_membro_tenant(_lead_tenant);

  SELECT * INTO p FROM public.lead_preferencias WHERE lead_id = _lead_id;
  IF NOT FOUND THEN RETURN 0; END IF;

  DELETE FROM public.lead_imovel_matches WHERE lead_id = _lead_id;

  INSERT INTO public.lead_imovel_matches (tenant_id, lead_id, imovel_id, score, motivo)
  SELECT
    p.tenant_id, _lead_id, i.id,
    (CASE WHEN p.finalidade IS NULL OR i.finalidade::text = p.finalidade THEN 25 ELSE 0 END)
    + (CASE WHEN array_length(p.tipos,1) IS NULL OR i.tipo::text = ANY(p.tipos) THEN 15 ELSE 0 END)
    + (CASE WHEN array_length(p.bairros,1) IS NULL OR i.endereco_bairro = ANY(p.bairros) THEN 15 ELSE 0 END)
    + (CASE WHEN array_length(p.cidades,1) IS NULL OR i.endereco_cidade = ANY(p.cidades) THEN 10 ELSE 0 END)
    + (CASE WHEN (p.preco_min IS NULL OR i.preco >= p.preco_min) AND (p.preco_max IS NULL OR i.preco <= p.preco_max) THEN 15 ELSE 0 END)
    + (CASE WHEN p.quartos_min IS NULL OR COALESCE(i.quartos,0) >= p.quartos_min THEN 10 ELSE 0 END)
    + (CASE WHEN p.vagas_min IS NULL OR COALESCE(i.vagas,0) >= p.vagas_min THEN 5 ELSE 0 END)
    + (CASE WHEN p.area_min IS NULL OR COALESCE(i.area_util,0) >= p.area_min THEN 5 ELSE 0 END)
    AS score,
    jsonb_build_object('finalidade', i.finalidade, 'tipo', i.tipo, 'bairro', i.endereco_bairro, 'preco', i.preco)
  FROM public.imoveis i
  WHERE i.tenant_id = p.tenant_id
    AND i.status::text = 'ativo';

  DELETE FROM public.lead_imovel_matches WHERE lead_id = _lead_id AND score < 40;
  GET DIAGNOSTICS cnt = ROW_COUNT;
  SELECT COUNT(*) INTO cnt FROM public.lead_imovel_matches WHERE lead_id = _lead_id;
  RETURN cnt;
END;
$function$;

-- 5) Fluxos públicos: passam a usar o miolo (sem checagem; chamados por anon) ----
CREATE OR REPLACE FUNCTION public.public_create_lead(_imovel_id uuid, _nome text, _email text, _telefone text, _mensagem text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  _tenant uuid;
  _corretor uuid;
  _lead_id uuid;
begin
  if length(coalesce(_nome,'')) < 2 then
    raise exception 'Nome obrigatório';
  end if;
  if length(coalesce(_nome,'')) > 200 then
    raise exception 'Nome muito longo';
  end if;
  if coalesce(length(_email),0) > 255 or coalesce(length(_telefone),0) > 40 or coalesce(length(_mensagem),0) > 2000 then
    raise exception 'Campos excedem limite';
  end if;

  select tenant_id, corretor_responsavel_id into _tenant, _corretor
    from public.imoveis
    where id = _imovel_id and publicado = true and status = 'ativo';

  if _tenant is null then
    raise exception 'Imóvel não encontrado';
  end if;

  if _corretor is null then
    _corretor := public._assign_lead_round_robin_interno(_tenant);
  end if;

  insert into public.leads(tenant_id, imovel_id, corretor_id, nome, email, telefone, mensagem, origem, status)
    values (_tenant, _imovel_id, _corretor, _nome, nullif(_email,''), nullif(_telefone,''), nullif(_mensagem,''), 'site', 'novo')
    returning id into _lead_id;

  if _corretor is not null then
    insert into public.lead_interacoes(lead_id, tenant_id, tipo, conteudo, metadata)
      values (_lead_id, _tenant, 'atribuicao', 'Atribuído automaticamente', jsonb_build_object('corretor_id', _corretor));
  end if;

  return _lead_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_create_tenant_lead(_tenant_slug text, _nome text, _email text, _telefone text, _mensagem text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  _tenant uuid;
  _corretor uuid;
  _lead_id uuid;
begin
  if length(coalesce(_nome,'')) < 2 then raise exception 'Nome obrigatório'; end if;
  if length(coalesce(_nome,'')) > 200 then raise exception 'Nome muito longo'; end if;
  if coalesce(length(_email),0) > 255 or coalesce(length(_telefone),0) > 40 or coalesce(length(_mensagem),0) > 2000 then
    raise exception 'Campos excedem limite';
  end if;

  select id into _tenant from public.tenants where slug = _tenant_slug;
  if _tenant is null then raise exception 'Imobiliária não encontrada'; end if;

  -- só aceita se o site estiver publicado
  if not exists (select 1 from public.tenant_site_settings where tenant_id = _tenant and publicado = true) then
    raise exception 'Site não publicado';
  end if;

  _corretor := public._assign_lead_round_robin_interno(_tenant);

  insert into public.leads(tenant_id, corretor_id, nome, email, telefone, mensagem, origem, status)
    values (_tenant, _corretor, _nome, nullif(_email,''), nullif(_telefone,''), nullif(_mensagem,''), 'site', 'novo')
    returning id into _lead_id;

  if _corretor is not null then
    insert into public.lead_interacoes(lead_id, tenant_id, tipo, conteudo, metadata)
      values (_lead_id, _tenant, 'atribuicao', 'Atribuído automaticamente (site)', jsonb_build_object('corretor_id', _corretor));
  end if;

  return _lead_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_solicitar_visita(_imovel_id uuid, _data_hora timestamp with time zone, _nome text, _email text, _telefone text, _mensagem text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _tenant uuid;
  _corretor uuid;
  _lead_id uuid;
  _visita_id uuid;
  _recentes int;
BEGIN
  IF length(coalesce(_nome,'')) < 2 THEN RAISE EXCEPTION 'Nome obrigatório'; END IF;
  IF length(coalesce(_nome,'')) > 200 THEN RAISE EXCEPTION 'Nome muito longo'; END IF;
  IF coalesce(length(_email),0) > 255 OR coalesce(length(_telefone),0) > 40 OR coalesce(length(_mensagem),0) > 2000 THEN
    RAISE EXCEPTION 'Campos excedem limite';
  END IF;
  IF _data_hora < now() THEN RAISE EXCEPTION 'Data/hora inválida'; END IF;
  IF _data_hora > now() + interval '90 days' THEN RAISE EXCEPTION 'Data muito distante'; END IF;

  -- Rate-limit: máximo 3 visitas pendentes/agendadas nas últimas 24h pelo mesmo contato
  IF coalesce(_email,'') <> '' OR coalesce(_telefone,'') <> '' THEN
    SELECT count(*) INTO _recentes
    FROM public.visitas v
    WHERE v.created_at > now() - interval '24 hours'
      AND v.status IN ('agendada','confirmada')
      AND (
        (coalesce(_email,'') <> '' AND lower(v.visitante_email) = lower(_email))
        OR (coalesce(_telefone,'') <> '' AND regexp_replace(coalesce(v.visitante_telefone,''),'\D','','g') = regexp_replace(_telefone,'\D','','g'))
      );
    IF _recentes >= 3 THEN
      RAISE EXCEPTION 'Muitas solicitações recentes. Tente novamente em algumas horas.';
    END IF;
  END IF;

  SELECT tenant_id, corretor_responsavel_id INTO _tenant, _corretor
  FROM public.imoveis
  WHERE id = _imovel_id AND publicado = true AND status = 'ativo';

  IF _tenant IS NULL THEN RAISE EXCEPTION 'Imóvel não encontrado'; END IF;
  IF _corretor IS NULL THEN _corretor := public._assign_lead_round_robin_interno(_tenant); END IF;

  INSERT INTO public.leads(tenant_id, imovel_id, corretor_id, nome, email, telefone, mensagem, origem, status)
  VALUES (_tenant, _imovel_id, _corretor, _nome,
          nullif(_email,''), nullif(_telefone,''),
          coalesce(nullif(_mensagem,''), 'Solicitação de visita pelo site'),
          'site', 'novo')
  RETURNING id INTO _lead_id;

  INSERT INTO public.visitas(
    tenant_id, imovel_id, lead_id, corretor_id, data_hora, status,
    visitante_nome, visitante_email, visitante_telefone, observacoes
  ) VALUES (
    _tenant, _imovel_id, _lead_id, _corretor, _data_hora, 'agendada',
    _nome, nullif(_email,''), nullif(_telefone,''), nullif(_mensagem,'')
  ) RETURNING id INTO _visita_id;

  RETURN _visita_id;
END;
$function$;
