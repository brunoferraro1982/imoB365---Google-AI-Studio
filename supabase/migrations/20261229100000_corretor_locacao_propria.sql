-- Corretor cria e edita as PRÓPRIAS locações (tipo 'locacao').
--
-- Até aqui as policies de escrita de contratos, contrato_partes, contrato_parcelas e
-- locacao_garantias liberavam só admin / juridico / financeiro (e super_admin). Esta migração
-- ACRESCENTA policies para o papel 'broker' — nenhuma policy existente é removida. Para admin,
-- juridico e financeiro nada muda.
--
-- Regras para o corretor (broker):
--   - Só locações (tipo = 'locacao'). Não cria nem altera contrato de venda.
--   - Só locações que ele criou (created_by = auth.uid()) ou vinculadas ao próprio cadastro de
--     corretor (contratos.corretor_id aponta para um corretores.user_id = auth.uid() do tenant).
--   - Não exclui: nenhuma policy de DELETE para broker.
--   - Não ativa: o contrato só entra no gate de ativação (ativarContrato) via admin/jurídico/
--     financeiro. Para broker, status = 'ativo' é recusado (USING e WITH CHECK). Locação já
--     ativa também não é editável por broker.
--   - Não pode vincular a locação a outro corretor (WITH CHECK: corretor_id nulo ou o próprio).
--   - Nas tabelas filhas, a parcela só pode ser criada/alterada como 'pendente' (nunca marcar
--     como paga, o que dispararia lançamento financeiro). Leitura continua como hoje (membro),
--     com uma exceção: contrato_parcelas ganha SELECT do broker apenas nas parcelas das próprias
--     locações (sem ela o UPDATE do wizard de edição não alcança nenhuma linha).
--
-- Funções auxiliares (SECURITY INVOKER onde possível, para que a própria RLS continue valendo):
--   corretor_do_usuario_no_tenant(corretor_id, tenant_id): verdadeiro se o corretor é o cadastro
--     do usuário logado neste tenant. SECURITY DEFINER só para ler corretores sem depender de
--     RLS de leitura; a função só responde sobre auth.uid() (nunca expõe outros corretores).
--   broker_pode_editar_locacao(contrato_id, tenant_id): verdadeiro se o contrato-pai é uma
--     locação editável pelo corretor logado. Usada pelas policies das tabelas filhas (EXISTS
--     via contrato-pai).
--
-- RPC criar_imovel_e_locacao (migração 20261228130000): continua SECURITY INVOKER, então roda
-- com a RLS acima. Única mudança: quando o chamador NÃO é admin/financeiro/juridico/super_admin,
-- a locação é gravada com corretor_id = o próprio cadastro de corretor (exigido pela policy de
-- INSERT). Sem cadastro de corretor no tenant, a RPC recusa com mensagem clara. Chamadores
-- administrativos mantêm exatamente o comportamento anterior.

-- ---------------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.corretor_do_usuario_no_tenant(p_corretor_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_corretor_id IS NOT NULL
     AND p_tenant_id IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.corretores c
       WHERE c.id = p_corretor_id
         AND c.tenant_id = p_tenant_id
         AND c.user_id = auth.uid()
     );
$$;

REVOKE ALL ON FUNCTION public.corretor_do_usuario_no_tenant(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corretor_do_usuario_no_tenant(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.broker_pode_editar_locacao(p_contrato_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.contratos ct
    WHERE ct.id = p_contrato_id
      AND ct.tenant_id = p_tenant_id
      AND ct.tipo = 'locacao'::public.contrato_tipo
      AND ct.status <> 'ativo'::public.contrato_status
      AND public.has_role_in_tenant(auth.uid(), ct.tenant_id, 'broker'::public.app_role)
      AND (
        ct.created_by = auth.uid()
        OR public.corretor_do_usuario_no_tenant(ct.corretor_id, ct.tenant_id)
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.broker_pode_editar_locacao(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- contratos (somente tipo 'locacao')
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS contratos_broker_locacao_insert ON public.contratos;
CREATE POLICY contratos_broker_locacao_insert ON public.contratos
  FOR INSERT TO authenticated
  WITH CHECK (
    tipo = 'locacao'::public.contrato_tipo
    AND status = 'rascunho'::public.contrato_status
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND created_by = auth.uid()
    AND public.corretor_do_usuario_no_tenant(corretor_id, tenant_id)
  );

DROP POLICY IF EXISTS contratos_broker_locacao_update ON public.contratos;
CREATE POLICY contratos_broker_locacao_update ON public.contratos
  FOR UPDATE TO authenticated
  USING (
    tipo = 'locacao'::public.contrato_tipo
    AND status <> 'ativo'::public.contrato_status
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND (
      created_by = auth.uid()
      OR public.corretor_do_usuario_no_tenant(corretor_id, tenant_id)
    )
  )
  WITH CHECK (
    tipo = 'locacao'::public.contrato_tipo
    AND status <> 'ativo'::public.contrato_status
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND (
      created_by = auth.uid()
      OR public.corretor_do_usuario_no_tenant(corretor_id, tenant_id)
    )
    AND (
      corretor_id IS NULL
      OR public.corretor_do_usuario_no_tenant(corretor_id, tenant_id)
    )
  );

-- ---------------------------------------------------------------------------
-- contrato_partes (via contrato-pai)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS partes_broker_locacao_insert ON public.contrato_partes;
CREATE POLICY partes_broker_locacao_insert ON public.contrato_partes
  FOR INSERT TO authenticated
  WITH CHECK (
    public.broker_pode_editar_locacao(contrato_id, tenant_id)
  );

DROP POLICY IF EXISTS partes_broker_locacao_update ON public.contrato_partes;
CREATE POLICY partes_broker_locacao_update ON public.contrato_partes
  FOR UPDATE TO authenticated
  USING (
    public.broker_pode_editar_locacao(contrato_id, tenant_id)
  )
  WITH CHECK (
    public.broker_pode_editar_locacao(contrato_id, tenant_id)
  );

-- ---------------------------------------------------------------------------
-- contrato_parcelas (via contrato-pai; só parcelas pendentes, nunca pagas)
-- ---------------------------------------------------------------------------

-- Leitura ampliada SOMENTE para as parcelas das próprias locações. A policy cp_read existente
-- (admin/financeiro) continua valendo para o restante. Sem esta policy o UPDATE do wizard de
-- edição não enxerga parcela nenhuma (RLS filtra) e o recálculo/numeração falham em silêncio.
DROP POLICY IF EXISTS cp_broker_locacao_select ON public.contrato_parcelas;
CREATE POLICY cp_broker_locacao_select ON public.contrato_parcelas
  FOR SELECT TO authenticated
  USING (
    public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.contratos ct
      WHERE ct.id = contrato_parcelas.contrato_id
        AND ct.tenant_id = contrato_parcelas.tenant_id
        AND ct.tipo = 'locacao'::public.contrato_tipo
        AND (
          ct.created_by = auth.uid()
          OR public.corretor_do_usuario_no_tenant(ct.corretor_id, ct.tenant_id)
        )
    )
  );

DROP POLICY IF EXISTS cp_broker_locacao_insert ON public.contrato_parcelas;
CREATE POLICY cp_broker_locacao_insert ON public.contrato_parcelas
  FOR INSERT TO authenticated
  WITH CHECK (
    tipo = 'parcela'::public.contrato_parcela_tipo
    AND status = 'pendente'::public.financeiro_status
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND public.broker_pode_editar_locacao(contrato_id, tenant_id)
  );

DROP POLICY IF EXISTS cp_broker_locacao_update ON public.contrato_parcelas;
CREATE POLICY cp_broker_locacao_update ON public.contrato_parcelas
  FOR UPDATE TO authenticated
  USING (
    status = 'pendente'::public.financeiro_status
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND public.broker_pode_editar_locacao(contrato_id, tenant_id)
  )
  WITH CHECK (
    tipo = 'parcela'::public.contrato_parcela_tipo
    AND status = 'pendente'::public.financeiro_status
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND public.broker_pode_editar_locacao(contrato_id, tenant_id)
  );

-- ---------------------------------------------------------------------------
-- locacao_garantias (via contrato-pai)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS lg_broker_locacao_insert ON public.locacao_garantias;
CREATE POLICY lg_broker_locacao_insert ON public.locacao_garantias
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND public.broker_pode_editar_locacao(contrato_id, tenant_id)
  );

DROP POLICY IF EXISTS lg_broker_locacao_update ON public.locacao_garantias;
CREATE POLICY lg_broker_locacao_update ON public.locacao_garantias
  FOR UPDATE TO authenticated
  USING (
    public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND public.broker_pode_editar_locacao(contrato_id, tenant_id)
  )
  WITH CHECK (
    public.has_role_in_tenant(auth.uid(), tenant_id, 'broker'::public.app_role)
    AND public.broker_pode_editar_locacao(contrato_id, tenant_id)
  );

-- ---------------------------------------------------------------------------
-- RPC criar_imovel_e_locacao: corretor_id do próprio corretor para chamadores sem papel
-- administrativo. Corpo idêntico ao da migração 20261228130000, exceto o bloco (1.5) e a
-- coluna corretor_id no INSERT de contratos. SECURITY INVOKER mantido.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.criar_imovel_e_locacao(
  p_tenant_id uuid DEFAULT NULL,
  p_imovel jsonb DEFAULT NULL,
  p_imovel_id uuid DEFAULT NULL,
  p_contrato jsonb DEFAULT NULL,
  p_partes jsonb DEFAULT NULL,
  p_garantia jsonb DEFAULT NULL,
  p_parcelas jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_imovel_id uuid;
  v_contrato_id uuid;
  v_corretor_id uuid;
BEGIN
  -- (0) Validação de forma dos parâmetros. Erros de forma nunca gravam nada.
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida' USING ERRCODE = '42501';
  END IF;
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Tenant não informado' USING ERRCODE = '22023';
  END IF;
  IF p_contrato IS NULL OR jsonb_typeof(p_contrato) <> 'object' THEN
    RAISE EXCEPTION 'Dados da locação inválidos' USING ERRCODE = '22023';
  END IF;
  IF p_partes IS NULL OR jsonb_typeof(p_partes) <> 'array' OR jsonb_array_length(p_partes) < 2 THEN
    RAISE EXCEPTION 'Informe o locador e o locatário' USING ERRCODE = '22023';
  END IF;
  IF p_parcelas IS NULL OR jsonb_typeof(p_parcelas) <> 'array' OR jsonb_array_length(p_parcelas) < 1 THEN
    RAISE EXCEPTION 'A locação precisa de ao menos uma parcela' USING ERRCODE = '22023';
  END IF;

  -- (0.5) Corretor responsável. Chamador sem papel administrativo (corretor) grava a locação
  -- vinculada ao próprio cadastro de corretor neste tenant; a policy contratos_broker_locacao_insert
  -- exige esse vínculo. Administrativos mantêm corretor_id como antes (NULL).
  IF NOT (
       public.has_role_in_tenant(v_uid, p_tenant_id, 'admin'::public.app_role)
    OR public.has_role_in_tenant(v_uid, p_tenant_id, 'financeiro'::public.app_role)
    OR public.has_role_in_tenant(v_uid, p_tenant_id, 'juridico'::public.app_role)
    OR public.has_role(v_uid, 'super_admin'::public.app_role)
  ) THEN
    SELECT c.id INTO v_corretor_id
    FROM public.corretores c
    WHERE c.tenant_id = p_tenant_id AND c.user_id = v_uid
    LIMIT 1;
    IF v_corretor_id IS NULL THEN
      RAISE EXCEPTION 'Seu usuário não tem cadastro de corretor neste tenant. Peça ao administrador da imobiliária.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- (1) Imóvel: novo (gravado aqui, dentro da transação) ou existente do mesmo tenant.
  IF p_imovel IS NOT NULL AND jsonb_typeof(p_imovel) = 'object' THEN
    INSERT INTO public.imoveis (
      tenant_id, created_by, titulo, slug, tipo, finalidade, status, publicado,
      endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro,
      endereco_cidade, endereco_uf, endereco_cep, quartos, banheiros, caracteristicas
    ) VALUES (
      p_tenant_id,
      v_uid,
      p_imovel->>'titulo',
      p_imovel->>'slug',
      (p_imovel->>'tipo')::public.imovel_tipo,
      'aluguel'::public.imovel_finalidade,
      'ativo'::public.imovel_status,
      false,
      p_imovel->>'endereco_logradouro',
      p_imovel->>'endereco_numero',
      p_imovel->>'endereco_complemento',
      p_imovel->>'endereco_bairro',
      p_imovel->>'endereco_cidade',
      p_imovel->>'endereco_uf',
      p_imovel->>'endereco_cep',
      (p_imovel->>'quartos')::integer,
      (p_imovel->>'banheiros')::integer,
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_imovel->'caracteristicas', '[]'::jsonb)))
    )
    RETURNING id INTO v_imovel_id;
  ELSIF p_imovel_id IS NOT NULL THEN
    -- Imóvel existente: precisa ser do tenant informado (e visível ao usuário pela RLS).
    PERFORM 1 FROM public.imoveis i WHERE i.id = p_imovel_id AND i.tenant_id = p_tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Imóvel não encontrado' USING ERRCODE = 'P0002';
    END IF;
    v_imovel_id := p_imovel_id;
  ELSE
    RAISE EXCEPTION 'Informe o imóvel da locação' USING ERRCODE = '22023';
  END IF;

  -- (2) Contrato de locação em rascunho (o trigger de módulo jurídico roda aqui, como antes).
  INSERT INTO public.contratos (
    tenant_id, tipo, status, imovel_id, created_by, corretor_id,
    valor, valor_iptu, valor_condominio, valor_seguro,
    taxas_adicionais, encargos_na_cobranca, deduzir_encargos_do_locador,
    dia_vencimento, data_inicio, data_fim, numero_parcelas, renovacao_automatica,
    observacoes, taxa_administracao_percentual, indice_reajuste,
    comissao_primeiro_aluguel_retida, comissao_percentual, comissao_valor
  ) VALUES (
    p_tenant_id,
    'locacao'::public.contrato_tipo,
    'rascunho'::public.contrato_status,
    v_imovel_id,
    v_uid,
    v_corretor_id,
    (p_contrato->>'valor')::numeric,
    (p_contrato->>'valor_iptu')::numeric,
    (p_contrato->>'valor_condominio')::numeric,
    (p_contrato->>'valor_seguro')::numeric,
    COALESCE(p_contrato->'taxas_adicionais', '[]'::jsonb),
    COALESCE(p_contrato->'encargos_na_cobranca', '{}'::jsonb),
    (p_contrato->>'deduzir_encargos_do_locador')::boolean,
    (p_contrato->>'dia_vencimento')::integer,
    (p_contrato->>'data_inicio')::date,
    (p_contrato->>'data_fim')::date,
    (p_contrato->>'numero_parcelas')::integer,
    (p_contrato->>'renovacao_automatica')::boolean,
    p_contrato->>'observacoes',
    (p_contrato->>'taxa_administracao_percentual')::numeric,
    p_contrato->>'indice_reajuste',
    (p_contrato->>'comissao_primeiro_aluguel_retida')::boolean,
    (p_contrato->>'comissao_percentual')::numeric,
    (p_contrato->>'comissao_valor')::numeric
  )
  RETURNING id INTO v_contrato_id;

  -- (3) Partes (locador, procurador opcional, locatário).
  INSERT INTO public.contrato_partes (
    tenant_id, contrato_id, papel, nome, documento, email, telefone,
    nacionalidade, estado_civil, profissao, rg, data_nascimento, endereco,
    chave_pix, cep, logradouro, numero, complemento, bairro, cidade, uf,
    conjuge, creci, responsabilidade
  )
  SELECT
    p_tenant_id,
    v_contrato_id,
    (p->>'papel')::public.parte_papel,
    p->>'nome',
    p->>'documento',
    p->>'email',
    p->>'telefone',
    p->>'nacionalidade',
    p->>'estado_civil',
    p->>'profissao',
    p->>'rg',
    (p->>'data_nascimento')::date,
    p->>'endereco',
    p->>'chave_pix',
    p->>'cep',
    p->>'logradouro',
    p->>'numero',
    p->>'complemento',
    p->>'bairro',
    p->>'cidade',
    p->>'uf',
    p->'conjuge',
    p->>'creci',
    p->>'responsabilidade'
  FROM jsonb_array_elements(p_partes) AS p;

  -- (4) Garantia principal (opcional). 'nenhuma' ou NULL não grava linha.
  IF p_garantia IS NOT NULL
     AND jsonb_typeof(p_garantia) = 'object'
     AND COALESCE(p_garantia->>'tipo', 'nenhuma') <> 'nenhuma' THEN
    INSERT INTO public.locacao_garantias (
      tenant_id, contrato_id, tipo, ativo, valor, dados, vencimento
    ) VALUES (
      p_tenant_id,
      v_contrato_id,
      p_garantia->>'tipo',
      true,
      NULL,
      COALESCE(p_garantia->'dados', '{}'::jsonb),
      (p_garantia->>'vencimento')::date
    );
  END IF;

  -- (5) Parcelas de aluguel (já calculadas no client; aqui só gravadas).
  INSERT INTO public.contrato_parcelas (
    tenant_id, contrato_id, numero, tipo, status, valor, valor_base,
    encargos_incluidos, encargos_detalhe, data_vencimento
  )
  SELECT
    p_tenant_id,
    v_contrato_id,
    (q->>'numero')::integer,
    'parcela'::public.contrato_parcela_tipo,
    'pendente'::public.financeiro_status,
    (q->>'valor')::numeric,
    (q->>'valor_base')::numeric,
    (q->>'encargos_incluidos')::numeric,
    COALESCE(q->'encargos_detalhe', '[]'::jsonb),
    (q->>'data_vencimento')::date
  FROM jsonb_array_elements(p_parcelas) AS q;

  RETURN jsonb_build_object('contrato_id', v_contrato_id, 'imovel_id', v_imovel_id);
END;
$$;

REVOKE ALL ON FUNCTION public.criar_imovel_e_locacao(uuid, jsonb, uuid, jsonb, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_imovel_e_locacao(uuid, jsonb, uuid, jsonb, jsonb, jsonb, jsonb)
  TO authenticated, service_role;
