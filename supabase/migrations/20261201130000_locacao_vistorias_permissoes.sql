-- Vistorias de locação: corretores (broker) e administradores podem registrar e editar.
-- Substitui a política de escrita que só admitia admin. Leitura continua por membro do tenant.
-- Aditiva no sentido de acesso: não altera dados.

DROP POLICY IF EXISTS lv_admin ON public.locacao_vistorias;

CREATE POLICY lv_escrita_admin_corretor ON public.locacao_vistorias
  FOR ALL TO authenticated
  USING (
    has_role_in_tenant(auth.uid(), tenant_id, 'admin'::app_role)
    OR has_role_in_tenant(auth.uid(), tenant_id, 'broker'::app_role)
    OR has_role(auth.uid(), 'super_admin'::app_role)
  )
  WITH CHECK (
    has_role_in_tenant(auth.uid(), tenant_id, 'admin'::app_role)
    OR has_role_in_tenant(auth.uid(), tenant_id, 'broker'::app_role)
    OR has_role(auth.uid(), 'super_admin'::app_role)
  );

-- Rollback (não executar automaticamente):
-- DROP POLICY IF EXISTS lv_escrita_admin_corretor ON public.locacao_vistorias;
-- CREATE POLICY lv_admin ON public.locacao_vistorias FOR ALL TO authenticated
--   USING (has_role_in_tenant(auth.uid(), tenant_id, 'admin'::app_role));
