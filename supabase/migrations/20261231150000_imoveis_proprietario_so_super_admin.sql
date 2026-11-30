-- Imóveis de proprietário (origem='proprietario') só podem ser acessados por super_admin
-- através das policies de membros do tenant. Decisão do dono: corretor e admin do Tenant 0
-- NÃO leem, criam, editam nem excluem imóvel de proprietário; só super_admin interage, se
-- necessário. O dono (proprietario_user_id = auth.uid()) continua pela policy
-- imoveis_proprietario_owner_read e pelas RPCs SECURITY DEFINER (não alteradas aqui).
--
-- Imóveis de tenant (origem='tenant') mantêm exatamente a condição de membership/role de antes.
--
-- Políticas recriadas (todas idempotentes, DROP IF EXISTS + CREATE):
--   imoveis_members_read   SELECT  membro do tenant AND (origem<>'proprietario' OR super_admin)
--   imoveis_broker_insert  INSERT  membro do tenant AND (origem<>'proprietario' OR super_admin)
--   imoveis_broker_update  UPDATE  membro do tenant AND (origem<>'proprietario' OR super_admin)
--   imoveis_admin_write    ALL     admin do tenant AND (origem<>'proprietario' OR super_admin)
--     (ALL cobre também DELETE de admin: passa a não apagar imóvel de proprietário)
--   imoveis_public_read      SELECT  anon: publicado+ativo+(aprovado p/ proprietário), igual a antes.
--   imoveis_public_read_auth SELECT  authenticated: mesma condição, e acrescenta que membro do
--     tenant (não super_admin) não lê imóvel de proprietário, mesmo publicado. Sem isso, a policy
--     pública (que vale também para authenticated) continuaria expondo a membros do Tenant 0 os
--     anúncios de proprietário já aprovados. Visitantes logados sem vínculo de tenant seguem vendo
--     os anúncios publicados, como antes.
--
-- Não alterado: imoveis_super_admin_all, imoveis_proprietario_owner_read, imoveis_public_read
-- para anon (anon nunca é membro, então a nova cláusula não se aplica a ele).

-- ---------------------------------------------------------------
-- SELECT de membros
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS imoveis_members_read ON public.imoveis;
CREATE POLICY imoveis_members_read ON public.imoveis
  FOR SELECT TO authenticated
  USING (
    public.is_member_of_tenant(auth.uid(), tenant_id)
    AND (origem <> 'proprietario' OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
  );

-- ---------------------------------------------------------------
-- INSERT / UPDATE de membros (corretor)
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS imoveis_broker_insert ON public.imoveis;
CREATE POLICY imoveis_broker_insert ON public.imoveis
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_member_of_tenant(auth.uid(), tenant_id)
    AND (origem <> 'proprietario' OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
  );

DROP POLICY IF EXISTS imoveis_broker_update ON public.imoveis;
CREATE POLICY imoveis_broker_update ON public.imoveis
  FOR UPDATE TO authenticated
  USING (
    public.is_member_of_tenant(auth.uid(), tenant_id)
    AND (origem <> 'proprietario' OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
  )
  WITH CHECK (
    public.is_member_of_tenant(auth.uid(), tenant_id)
    AND (origem <> 'proprietario' OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
  );

-- ---------------------------------------------------------------
-- ALL do admin do tenant (inclui UPDATE e DELETE)
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS imoveis_admin_write ON public.imoveis;
CREATE POLICY imoveis_admin_write ON public.imoveis
  FOR ALL TO authenticated
  USING (
    public.has_role_in_tenant(auth.uid(), tenant_id, 'admin'::public.app_role)
    AND (origem <> 'proprietario' OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
  )
  WITH CHECK (
    public.has_role_in_tenant(auth.uid(), tenant_id, 'admin'::public.app_role)
    AND (origem <> 'proprietario' OR public.has_role(auth.uid(), 'super_admin'::public.app_role))
  );

-- ---------------------------------------------------------------
-- Leitura pública. Duas policies separadas para que o role anon nunca avalie
-- funções de membership (anon não tem EXECUTE nelas e a avaliação quebraria a leitura).
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS imoveis_public_read ON public.imoveis;
CREATE POLICY imoveis_public_read ON public.imoveis
  FOR SELECT TO anon
  USING (
    publicado = true
    AND status = 'ativo'::imovel_status
    AND (origem <> 'proprietario' OR moderacao_status = 'aprovado')
  );

DROP POLICY IF EXISTS imoveis_public_read_auth ON public.imoveis;
CREATE POLICY imoveis_public_read_auth ON public.imoveis
  FOR SELECT TO authenticated
  USING (
    publicado = true
    AND status = 'ativo'::imovel_status
    AND (origem <> 'proprietario' OR moderacao_status = 'aprovado')
    AND NOT (
      origem = 'proprietario'
      AND public.is_member_of_tenant(auth.uid(), tenant_id)
      AND NOT public.has_role(auth.uid(), 'super_admin'::public.app_role)
    )
  );
