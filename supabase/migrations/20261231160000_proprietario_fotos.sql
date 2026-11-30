-- =============================================================================
-- Fotos do anúncio do PROPRIETÁRIO PF (bucket imovel-fotos + tabela imovel_fotos).
--
-- Até aqui o proprietário não tinha caminho de escrita para fotos. Esta
-- migração acrescenta, sem alterar a semântica das policies de imoveis:
--
--   (a) storage.objects (bucket imovel-fotos): o dono escreve somente em
--       proprietario/<auth.uid()>/<imovel_id>/<arquivo>, e só se o imóvel for
--       dele e estiver em rascunho ou rejeitado.
--   (b) public.imovel_fotos: o dono lê e escreve as fotos dos próprios imóveis
--       (mesmo critério), com teto de 20 fotos por imóvel (trigger).
--   (c) Nenhuma policy para anon.
--
-- Correção necessária (achado de QA em dev, 2026-11-29): as policies
-- existentes de storage do bucket imovel-fotos ("imovel-fotos admin/member
-- write|update|delete") convertem o PRIMEIRO segmento do caminho para uuid
-- (storage.foldername(name))[1]::uuid. Um caminho que começa com
-- 'proprietario/' falha com 22P02 antes mesmo de as policies do dono serem
-- avaliadas, para qualquer usuário. Essas 6 policies são recriadas aqui usando
-- public._uuid_seguro(), que devolve NULL em vez de lançar erro. Para caminhos
-- uuid válidos, a semântica é idêntica à anterior.
--
-- Restrição adicional (RESTRICTIVE): imóvel de proprietário só aceita escrita
-- de fotos pelo próprio dono ou por super_admin. Sem isso, qualquer membro do
-- Tenant 0 (corretor ou admin) herdaria escrita via imovel_fotos_broker_write
-- e imovel_fotos_admin_write. Imóveis de tenant não são afetados.
--
-- Fora do escopo desta migração (não alterado): policies de public.imoveis
-- (tratadas em 20261231150000) e o fluxo de reenvio para análise.
--
-- Idempotente: pode ser reaplicada sem erro.
-- Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Helpers (SECURITY DEFINER, search_path fixo, sem EXECUTE para anon)
-- -----------------------------------------------------------------------------

-- Converte texto em uuid, ou NULL quando não é um uuid válido (nunca lança erro).
CREATE OR REPLACE FUNCTION public._uuid_seguro(p text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p::uuid
  END
$function$;

REVOKE ALL ON FUNCTION public._uuid_seguro(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._uuid_seguro(text) TO authenticated, service_role;

-- true quando o imóvel é de proprietário e pertence ao usuário autenticado.
CREATE OR REPLACE FUNCTION public._proprietario_e_dono_imovel(p_imovel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.imoveis i
     WHERE i.id = p_imovel_id
       AND i.origem = 'proprietario'
       AND i.proprietario_user_id = auth.uid()
  )
$function$;

-- true quando o dono pode alterar fotos: imóvel dele em rascunho ou rejeitado.
-- Em análise ou aprovado, a alteração só ocorre pelo fluxo de reenvio.
CREATE OR REPLACE FUNCTION public._proprietario_imovel_editavel(p_imovel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.imoveis i
     WHERE i.id = p_imovel_id
       AND i.origem = 'proprietario'
       AND i.proprietario_user_id = auth.uid()
       AND i.moderacao_status IN ('rascunho', 'rejeitado')
  )
$function$;

-- Extrai o id do imóvel de um caminho proprietario/<uid>/<imovel_id>/<arquivo>.
-- Devolve NULL quando o caminho não segue exatamente esse formato ou quando o
-- segundo segmento não é o uid do usuário autenticado.
CREATE OR REPLACE FUNCTION public._proprietario_imovel_do_path(p_name text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $function$
DECLARE
  v_pastas text[];
BEGIN
  v_pastas := storage.foldername(p_name);
  IF v_pastas IS NULL OR cardinality(v_pastas) <> 3 THEN
    RETURN NULL;
  END IF;
  IF v_pastas[1] IS DISTINCT FROM 'proprietario'
     OR v_pastas[2] IS DISTINCT FROM auth.uid()::text THEN
    RETURN NULL;
  END IF;
  RETURN public._uuid_seguro(v_pastas[3]);
END;
$function$;

-- Restrição RESTRICTIVE para imovel_fotos e storage: imóvel de proprietário só
-- aceita escrita do próprio dono ou de super_admin. Imóvel de tenant: sempre true.
CREATE OR REPLACE FUNCTION public._imovel_foto_escrita_ok(p_imovel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_imovel_id IS NULL
      OR NOT EXISTS (
           SELECT 1 FROM public.imoveis i
            WHERE i.id = p_imovel_id AND i.origem = 'proprietario'
         )
      OR public.is_super_admin_safe()
      OR public._proprietario_e_dono_imovel(p_imovel_id)
$function$;

REVOKE ALL ON FUNCTION public._proprietario_e_dono_imovel(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._proprietario_imovel_editavel(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._proprietario_imovel_do_path(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._imovel_foto_escrita_ok(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._proprietario_e_dono_imovel(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._proprietario_imovel_editavel(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._proprietario_imovel_do_path(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._imovel_foto_escrita_ok(uuid) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2) Teto de 20 fotos por imóvel de proprietário (trigger, sob lock por imóvel)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_imovel_fotos_limite_proprietario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_origem text;
  v_count int;
BEGIN
  SELECT i.origem INTO v_origem FROM public.imoveis i WHERE i.id = NEW.imovel_id;
  IF v_origem IS DISTINCT FROM 'proprietario' THEN
    RETURN NEW;
  END IF;

  -- Lock por imóvel: duas inserções concorrentes não ultrapassam o teto.
  PERFORM pg_advisory_xact_lock(hashtext('imovel_fotos_proprietario:' || NEW.imovel_id::text));

  SELECT count(*) INTO v_count FROM public.imovel_fotos f WHERE f.imovel_id = NEW.imovel_id;
  IF v_count >= 20 THEN
    RAISE EXCEPTION 'Limite de 20 fotos por imóvel atingido. Remova alguma foto antes de adicionar outra.'
      USING ERRCODE = 'PR004';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tg_imovel_fotos_limite_proprietario() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS tg_imovel_fotos_limite_proprietario ON public.imovel_fotos;
CREATE TRIGGER tg_imovel_fotos_limite_proprietario
  BEFORE INSERT ON public.imovel_fotos
  FOR EACH ROW EXECUTE FUNCTION public.tg_imovel_fotos_limite_proprietario();

-- -----------------------------------------------------------------------------
-- 3) GRANT explícito (RLS continua sendo a barreira; anon não recebe policy)
-- -----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imovel_fotos TO authenticated;
GRANT ALL ON public.imovel_fotos TO service_role;

-- -----------------------------------------------------------------------------
-- 4) imovel_fotos: policies do dono (sem nenhuma policy para anon)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS imovel_fotos_proprietario_read ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_read ON public.imovel_fotos
  FOR SELECT TO authenticated
  USING (public._proprietario_e_dono_imovel(imovel_id));

DROP POLICY IF EXISTS imovel_fotos_proprietario_insert ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_insert ON public.imovel_fotos
  FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = public.tenant0_id()
    AND public._proprietario_imovel_editavel(imovel_id)
    AND storage_path_original IS NULL
    AND starts_with(storage_path, 'proprietario/' || auth.uid()::text || '/' || imovel_id::text || '/')
  );

DROP POLICY IF EXISTS imovel_fotos_proprietario_update ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_update ON public.imovel_fotos
  FOR UPDATE TO authenticated
  USING (public._proprietario_imovel_editavel(imovel_id))
  WITH CHECK (
    tenant_id = public.tenant0_id()
    AND public._proprietario_imovel_editavel(imovel_id)
    AND storage_path_original IS NULL
    AND starts_with(storage_path, 'proprietario/' || auth.uid()::text || '/' || imovel_id::text || '/')
  );

DROP POLICY IF EXISTS imovel_fotos_proprietario_delete ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_delete ON public.imovel_fotos
  FOR DELETE TO authenticated
  USING (public._proprietario_imovel_editavel(imovel_id));

-- Restrição: escrita em foto de imóvel de proprietário só pelo dono ou super_admin.
DROP POLICY IF EXISTS imovel_fotos_proprietario_restritiva_insert ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_restritiva_insert ON public.imovel_fotos
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public._imovel_foto_escrita_ok(imovel_id));

DROP POLICY IF EXISTS imovel_fotos_proprietario_restritiva_update ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_restritiva_update ON public.imovel_fotos
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public._imovel_foto_escrita_ok(imovel_id))
  WITH CHECK (public._imovel_foto_escrita_ok(imovel_id));

DROP POLICY IF EXISTS imovel_fotos_proprietario_restritiva_delete ON public.imovel_fotos;
CREATE POLICY imovel_fotos_proprietario_restritiva_delete ON public.imovel_fotos
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public._imovel_foto_escrita_ok(imovel_id));

-- -----------------------------------------------------------------------------
-- 5) storage.objects (bucket imovel-fotos)
-- -----------------------------------------------------------------------------

-- 5a) Policies existentes que convertiam o 1º segmento para uuid sem guarda.
--     Recriadas com _uuid_seguro(); mesma semântica para caminhos uuid válidos.
DROP POLICY IF EXISTS "imovel-fotos admin write" ON storage.objects;
CREATE POLICY "imovel-fotos admin write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'imovel-fotos'
    AND has_role_in_tenant(auth.uid(), public._uuid_seguro((storage.foldername(name))[1]), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "imovel-fotos admin update" ON storage.objects;
CREATE POLICY "imovel-fotos admin update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND has_role_in_tenant(auth.uid(), public._uuid_seguro((storage.foldername(name))[1]), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "imovel-fotos admin delete" ON storage.objects;
CREATE POLICY "imovel-fotos admin delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND has_role_in_tenant(auth.uid(), public._uuid_seguro((storage.foldername(name))[1]), 'admin'::app_role)
  );

DROP POLICY IF EXISTS "imovel-fotos member write" ON storage.objects;
CREATE POLICY "imovel-fotos member write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'imovel-fotos'
    AND is_member_of_tenant(auth.uid(), public._uuid_seguro((storage.foldername(name))[1]))
  );

DROP POLICY IF EXISTS "imovel-fotos member update" ON storage.objects;
CREATE POLICY "imovel-fotos member update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND is_member_of_tenant(auth.uid(), public._uuid_seguro((storage.foldername(name))[1]))
  );

DROP POLICY IF EXISTS "imovel-fotos member delete" ON storage.objects;
CREATE POLICY "imovel-fotos member delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND is_member_of_tenant(auth.uid(), public._uuid_seguro((storage.foldername(name))[1]))
  );

-- 5b) Policies do dono: caminho proprietario/<uid>/<imovel_id>/<arquivo>.
DROP POLICY IF EXISTS "imovel-fotos proprietario write" ON storage.objects;
CREATE POLICY "imovel-fotos proprietario write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'imovel-fotos'
    AND public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
  );

DROP POLICY IF EXISTS "imovel-fotos proprietario update" ON storage.objects;
CREATE POLICY "imovel-fotos proprietario update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
  )
  WITH CHECK (
    bucket_id = 'imovel-fotos'
    AND public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
  );

DROP POLICY IF EXISTS "imovel-fotos proprietario delete" ON storage.objects;
CREATE POLICY "imovel-fotos proprietario delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
  );

-- 5c) Restrição RESTRICTIVE no storage: caminho de tenant ({tenant}/{imovel}/...)
--     que aponte para imóvel de proprietário só aceita o dono ou super_admin.
--     Caminhos proprietario/... são tratados pelas policies de 5b.
DROP POLICY IF EXISTS "imovel-fotos proprietario restritiva write" ON storage.objects;
CREATE POLICY "imovel-fotos proprietario restritiva write" ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'imovel-fotos'
    OR (storage.foldername(name))[1] = 'proprietario'
    OR public._imovel_foto_escrita_ok(public._uuid_seguro((storage.foldername(name))[2]))
  );

DROP POLICY IF EXISTS "imovel-fotos proprietario restritiva update" ON storage.objects;
CREATE POLICY "imovel-fotos proprietario restritiva update" ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    bucket_id <> 'imovel-fotos'
    OR (storage.foldername(name))[1] = 'proprietario'
    OR public._imovel_foto_escrita_ok(public._uuid_seguro((storage.foldername(name))[2]))
  )
  WITH CHECK (
    bucket_id <> 'imovel-fotos'
    OR (storage.foldername(name))[1] = 'proprietario'
    OR public._imovel_foto_escrita_ok(public._uuid_seguro((storage.foldername(name))[2]))
  );

DROP POLICY IF EXISTS "imovel-fotos proprietario restritiva delete" ON storage.objects;
CREATE POLICY "imovel-fotos proprietario restritiva delete" ON storage.objects
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    bucket_id <> 'imovel-fotos'
    OR (storage.foldername(name))[1] = 'proprietario'
    OR public._imovel_foto_escrita_ok(public._uuid_seguro((storage.foldername(name))[2]))
  );

-- Nenhuma policy para anon: leitura pública do bucket continua a da policy
-- "imovel-fotos public read" (inalterada).
