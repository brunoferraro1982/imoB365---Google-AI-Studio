-- Chamado do anunciante (proprietário PF) notifica a fila de corretores do Tenant 0.
--
-- Mesmo critério do fan-out de conversas do chat (src/lib/chatProprietarioNotify.ts,
-- chat.functions.ts > notificarFilaProprietario):
--  * só quando o chamado nasce de um imóvel de origem 'proprietario' do Tenant 0;
--  * destinatários: broker/admin/super_admin ativos (profiles.aprovado) com papel
--    no Tenant 0, sem duplicata, sem o próprio remetente, no máximo 50 (ordem de
--    antiguidade do papel);
--  * texto com e-mail e CPF mascarados, nome abreviado, corte em 140 (trecho) e 200 (total).
--
-- Chamado de cliente comum (sem imóvel de proprietário no contexto) NÃO notifica a fila.
-- A notificação é feita dentro da própria RPC SECURITY DEFINER, então não depende
-- de sessão nem de chamada extra pelo navegador.

-- ---------------------------------------------------------------------------
-- 1) Helper interno (não exposto a visitantes)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._notificar_fila_chamado_tenant0(
  _chamado_id uuid,
  _numero text,
  _tenant_id uuid,
  _remetente uuid,
  _nome text,
  _mensagem text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _t0 uuid;
  _destinatarios uuid[];
  _partes text[];
  _nome_abrev text;
  _trecho text;
  _texto text;
BEGIN
  SELECT id INTO _t0 FROM public.tenants WHERE slug = 'imob365' LIMIT 1;
  IF _t0 IS NULL OR _tenant_id IS DISTINCT FROM _t0 THEN
    RETURN;
  END IF;

  -- Membros do Tenant 0 elegíveis (mesmo critério do chat: papel no Tenant 0 + aprovado).
  SELECT coalesce(array_agg(x.uid ORDER BY x.ord), '{}')
    INTO _destinatarios
    FROM (
      SELECT ur.user_id AS uid, min(ur.created_at) AS ord
        FROM public.user_roles ur
        JOIN public.profiles p ON p.id = ur.user_id AND p.aprovado = true
       WHERE ur.tenant_id = _t0
         AND ur.role IN ('broker', 'admin', 'super_admin')
         AND ur.user_id IS DISTINCT FROM _remetente
       GROUP BY ur.user_id
       ORDER BY min(ur.created_at)
       LIMIT 50
    ) x;

  IF coalesce(array_length(_destinatarios, 1), 0) = 0 THEN
    RETURN;
  END IF;

  -- Nome abreviado: "Maria Silva" -> "Maria S."; e-mail como nome nunca vai pra notificação.
  IF coalesce(_nome, '') = '' OR position('@' IN _nome) > 0 THEN
    _nome_abrev := 'Proprietário';
  ELSE
    _partes := regexp_split_to_array(btrim(_nome), '\s+');
    IF array_length(_partes, 1) = 1 THEN
      _nome_abrev := left(_partes[1], 30);
    ELSE
      _nome_abrev := left(_partes[1], 30) || ' ' || upper(left(_partes[array_length(_partes, 1)], 1)) || '.';
    END IF;
  END IF;

  -- Máscara aplicada ao conteúdo COMPLETO, depois o corte (igual mascararDadosSensiveis).
  _trecho := left(
    regexp_replace(
      regexp_replace(coalesce(_mensagem, ''), '[\w.+-]+@[\w-]+(\.[\w-]+)+', '[e-mail]', 'g'),
      '\y\d{3}\.?\d{3}\.?\d{3}-?\d{2}\y', '[documento]', 'g'
    ),
    140
  );
  _texto := left(_nome_abrev || ': ' || _trecho, 200);

  INSERT INTO public.notifications (tenant_id, user_id, tipo, titulo, mensagem, link, metadata)
  SELECT _t0,
         d.uid,
         'chamado_fila_proprietario',
         'Novo chamado de proprietário',
         _texto,
         '/app/atendimento/chamados',
         jsonb_build_object('chamado_id', _chamado_id, 'numero', _numero, 'origem', 'proprietario')
    FROM unnest(_destinatarios) AS d(uid);
END;
$$;

REVOKE ALL ON FUNCTION public._notificar_fila_chamado_tenant0(uuid, text, uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) public_create_chamado: mesmo corpo de 20260728310000, + fan-out da fila
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_create_chamado(
  _nome text,
  _email text,
  _telefone text,
  _mensagem text,
  _categoria text DEFAULT 'outro',
  _imovel_id uuid DEFAULT NULL,
  _corretor_slug text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _tenant uuid;
  _responsavel chamado_responsavel_tipo := 'imob365';
  _solicitante_tipo chamado_solicitante_tipo := 'anonimo';
  _user_id uuid := auth.uid();
  _chamado_id uuid;
  _numero text;
  _origem_imovel text;
BEGIN
  IF length(coalesce(_nome,'')) < 2 THEN RAISE EXCEPTION 'Nome obrigatório'; END IF;
  IF length(coalesce(_nome,'')) > 200 THEN RAISE EXCEPTION 'Nome muito longo'; END IF;
  IF length(coalesce(_mensagem,'')) < 5 THEN RAISE EXCEPTION 'Mensagem obrigatória'; END IF;
  IF coalesce(length(_email),0) > 255 OR coalesce(length(_telefone),0) > 40
     OR coalesce(length(_mensagem),0) > 2000 THEN
    RAISE EXCEPTION 'Campos excedem limite';
  END IF;

  -- Roteamento determinístico por contexto (não é match/adivinhação entre
  -- tenants candidatos): se veio de um imóvel ou corretor específico, o
  -- tenant já é conhecido e o chamado vai direto pro balcão daquele tenant.
  IF _imovel_id IS NOT NULL THEN
    SELECT tenant_id, origem INTO _tenant, _origem_imovel FROM public.imoveis WHERE id = _imovel_id;
  ELSIF _corretor_slug IS NOT NULL THEN
    SELECT tenant_id INTO _tenant FROM public.corretores WHERE slug = _corretor_slug;
  END IF;

  IF _tenant IS NOT NULL THEN
    _responsavel := 'tenant';
    _solicitante_tipo := 'cliente_final';
  END IF;

  IF _user_id IS NOT NULL THEN
    IF _tenant IS NULL AND _categoria = 'problema_plataforma'
       AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id) THEN
      -- Membro de tenant reportando problema da própria plataforma —
      -- sempre vai pro balcão imoB365, nunca é roteado a um tenant.
      _solicitante_tipo := 'tenant_member';
      SELECT tenant_id INTO _tenant FROM public.user_roles WHERE user_id = _user_id LIMIT 1;
    ELSIF _tenant IS NULL THEN
      _solicitante_tipo := 'cliente_final';
    END IF;
  END IF;

  INSERT INTO public.chamados (
    responsavel_tipo, tenant_id, solicitante_tipo, solicitante_user_id,
    solicitante_nome, solicitante_email, solicitante_telefone,
    categoria, canal_origem, contexto, assunto
  ) VALUES (
    _responsavel, _tenant, _solicitante_tipo, _user_id,
    _nome, nullif(_email,''), nullif(_telefone,''),
    _categoria::chamado_categoria, 'web_formulario',
    jsonb_strip_nulls(jsonb_build_object('imovel_id', _imovel_id, 'corretor_slug', _corretor_slug)),
    left(_mensagem, 120)
  )
  RETURNING id, numero INTO _chamado_id, _numero;

  INSERT INTO public.chamado_mensagens (chamado_id, autor_tipo, canal, conteudo)
  VALUES (_chamado_id, 'cliente', 'web_formulario', _mensagem);

  -- Anunciante (imóvel de proprietário PF do Tenant 0): avisa a fila de corretores.
  IF _origem_imovel = 'proprietario' THEN
    PERFORM public._notificar_fila_chamado_tenant0(
      _chamado_id, _numero, _tenant, _user_id, _nome, _mensagem
    );
  END IF;

  RETURN jsonb_build_object('id', _chamado_id, 'numero', _numero);
END;
$$;

REVOKE ALL ON FUNCTION public.public_create_chamado(text,text,text,text,text,uuid,text) FROM public;
GRANT EXECUTE ON FUNCTION public.public_create_chamado(text,text,text,text,text,uuid,text) TO anon, authenticated;
