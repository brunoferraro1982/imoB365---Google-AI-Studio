-- Consulta de crédito por tenant (BYO provedor).
--
-- Cada imobiliária escolhe o provedor de análise de crédito em
-- Configurações > Integrações > Crédito (Simulação, Serasa via Asaas,
-- LocaCheck, outro). A configuração fica em tenant_integracoes_financeiras
-- com tipo = 'consulta_credito' (a chave de API é cifrada no servidor,
-- como no Asaas — nunca volta ao navegador).
--
-- Migração ADITIVA: só amplia o CHECK de tipo e cria consultas_credito.
-- Não altera dados existentes. Não aplicar automaticamente em produção
-- (ver fluxo em CLAUDE.md).

-- 1) Aceita o novo tipo de integração.
ALTER TABLE public.tenant_integracoes_financeiras
  DROP CONSTRAINT IF EXISTS tenant_integracoes_financeiras_tipo_check;

ALTER TABLE public.tenant_integracoes_financeiras
  ADD CONSTRAINT tenant_integracoes_financeiras_tipo_check
  CHECK (tipo IN ('conciliacao_bancaria', 'erp', 'consulta_credito'));

-- 2) Log de cada consulta de crédito (LGPD: finalidade, consentimento e
--    trilha de auditoria). NÃO guarda CPF em claro: apenas a forma mascarada.
CREATE TABLE public.consultas_credito (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  usuario_id uuid,
  parte_id uuid REFERENCES public.contrato_partes(id) ON DELETE SET NULL,
  cpf_mascarado text NOT NULL,
  provedor text NOT NULL,
  resultado jsonb NOT NULL DEFAULT '{}'::jsonb,
  consentimento_em timestamptz NOT NULL,
  finalidade text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT consultas_credito_cpf_mascarado_chk
    CHECK (cpf_mascarado ~ '^[0-9]{3}\.\*\*\*\.\*\*\*-[0-9]{2}$')
);

CREATE INDEX idx_consultas_credito_tenant_created
  ON public.consultas_credito(tenant_id, created_at DESC);
CREATE INDEX idx_consultas_credito_parte
  ON public.consultas_credito(parte_id);

ALTER TABLE public.consultas_credito ENABLE ROW LEVEL SECURITY;

-- GRANT explícito: tabela criada via psql no self-host não herda o default ACL.
GRANT SELECT, INSERT ON public.consultas_credito TO authenticated, service_role;

-- Leitura: admin, financeiro e quem tem o papel de broker do tenant (quem
-- faz a locação) e super_admin.
CREATE POLICY "consultas_credito_members_read" ON public.consultas_credito
  FOR SELECT TO authenticated
  USING (
    is_member_of_tenant(auth.uid(), tenant_id)
    AND (
      has_role_in_tenant(auth.uid(), tenant_id, 'admin')
      OR has_role_in_tenant(auth.uid(), tenant_id, 'financeiro')
      OR has_role_in_tenant(auth.uid(), tenant_id, 'broker')
    )
  );

-- Inserção: somente membros do tenant, registrando o próprio usuário.
CREATE POLICY "consultas_credito_members_insert" ON public.consultas_credito
  FOR INSERT TO authenticated
  WITH CHECK (
    is_member_of_tenant(auth.uid(), tenant_id)
    AND usuario_id = auth.uid()
  );

-- Log imutável para usuários comuns: sem UPDATE/DELETE para o tenant.
CREATE POLICY "consultas_credito_super_admin_all" ON public.consultas_credito
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'))
  WITH CHECK (has_role(auth.uid(), 'super_admin'));
