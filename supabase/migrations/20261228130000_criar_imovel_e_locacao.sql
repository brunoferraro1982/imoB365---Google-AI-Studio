-- Criação atômica de locação (imóvel + contrato + partes + garantia + parcelas).
--
-- Antes: o wizard gravava o imóvel primeiro (passo 1), depois o contrato, as partes, a garantia
-- e as parcelas, cada um por uma chamada separada do client. Se um passo falhava, o wizard
-- tentava desfazer chamando excluirImovel. Corretores não excluem imóvel (só admin/super_admin),
-- então a falha deixava imóvel órfão.
--
-- Agora: uma chamada desta função = uma transação. Qualquer exceção desfaz TUDO (imóvel incluso).
-- Não há mais compensação no client.
--
-- SECURITY INVOKER: roda com o JWT do usuário e com a RLS das tabelas. Não há bypass.
-- Cada INSERT é checado pela policy da própria tabela (contratos, contrato_partes,
-- locacao_garantias, contrato_parcelas, imoveis), exatamente como o wizard fazia antes.
-- O tenant vem do parâmetro p_tenant_id, mas a RLS de INSERT rejeita tenant que o usuário
-- não administra. O created_by é sempre auth.uid(), nunca o valor enviado pelo client.
--
-- Parâmetros (todos montados pelo wizard e validados com Zod na server function):
--   p_tenant_id  uuid    tenant da locação.
--   p_imovel     jsonb   dados do imóvel NOVO. NULL quando a locação usa imóvel existente.
--   p_imovel_id  uuid    imóvel EXISTENTE (usado só quando p_imovel é NULL). Precisa ser do mesmo tenant.
--   p_contrato   jsonb   campos da locação: valor, valor_iptu/condominio/seguro, taxas_adicionais,
--                        encargos_na_cobranca, deduzir_encargos_do_locador, dia_vencimento,
--                        data_inicio, data_fim, numero_parcelas, renovacao_automatica, observacoes,
--                        taxa_administracao_percentual, indice_reajuste, comissao_primeiro_aluguel_retida,
--                        comissao_percentual, comissao_valor.
--   p_partes     jsonb   array: locador, procurador (opcional) e locatario. Mínimo 2 partes.
--   p_garantia   jsonb   NULL ou {tipo, dados, vencimento}. Tipo 'nenhuma' não grava nada.
--   p_parcelas   jsonb   array de parcelas de aluguel já calculadas (numero, valor, valor_base,
--                        encargos_incluidos, encargos_detalhe, data_vencimento). Mínimo 1.
--
-- Retorno: {"contrato_id": uuid, "imovel_id": uuid}.

-- DEFAULT NULL em todos os parâmetros: o client omite os que não se aplicam (ex.: p_imovel_id
-- quando o imóvel é novo), e o tipo gerado pelo Supabase fica opcional em vez de obrigar null.
DROP FUNCTION IF EXISTS public.criar_imovel_e_locacao(uuid, jsonb, uuid, jsonb, jsonb, jsonb, jsonb);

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
    tenant_id, tipo, status, imovel_id, created_by,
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
