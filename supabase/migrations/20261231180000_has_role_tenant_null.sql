-- =============================================================================
-- has_role_in_tenant: papel global (user_roles.tenant_id IS NULL) não concede
-- papel de tenant.
--
-- Antes: `(tenant_id = _tenant_id OR tenant_id IS NULL)` fazia um papel sem
-- tenant (global) valer em qualquer tenant. Agora só conta papel cujo
-- tenant_id é NOT NULL e igual ao informado. Como `tenant_id = NULL` nunca é
-- verdadeiro, um _tenant_id NULL também não concede nada.
--
-- super_admin continua funcionando pela has_role() própria, que não depende
-- desta função.
--
-- Mesma assinatura, CREATE OR REPLACE, idempotente.
-- Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.has_role_in_tenant(_user_id uuid, _tenant_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id
      and role = _role
      and tenant_id is not null
      and tenant_id = _tenant_id
  );
$function$;
