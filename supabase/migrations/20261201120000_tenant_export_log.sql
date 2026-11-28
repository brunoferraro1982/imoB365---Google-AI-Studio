-- Registro de exportações completas de dados da imobiliária (quem, quando, quais tabelas, tamanho).
-- Aditiva: não altera tabelas existentes.
CREATE TABLE IF NOT EXISTS public.tenant_export_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL,
  tabelas text[] NOT NULL DEFAULT '{}',
  linhas integer NOT NULL DEFAULT 0,
  bytes bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_export_log_tenant_idx ON public.tenant_export_log (tenant_id, created_at DESC);

ALTER TABLE public.tenant_export_log ENABLE ROW LEVEL SECURITY;

-- Só o admin do tenant lê e registra exportações do próprio tenant.
CREATE POLICY tel_admin_select ON public.tenant_export_log FOR SELECT TO authenticated
  USING (public.has_role_in_tenant(auth.uid(), tenant_id, 'admin'::app_role));

CREATE POLICY tel_admin_insert ON public.tenant_export_log FOR INSERT TO authenticated
  WITH CHECK (
    usuario_id = auth.uid()
    AND public.has_role_in_tenant(auth.uid(), tenant_id, 'admin'::app_role)
  );

-- Sem políticas de UPDATE/DELETE: o log é append-only para usuários.
-- Tabelas criadas em produção precisam de grant explícito (ver contrato_modelos).
GRANT SELECT, INSERT ON public.tenant_export_log TO authenticated, service_role;
