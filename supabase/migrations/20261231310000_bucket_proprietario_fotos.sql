-- =============================================================================
-- Fotos de anúncio de PESSOA FÍSICA (origem='proprietario') em bucket PRIVADO.
--
-- Decisão do dono: foto de anúncio PF não pode ficar acessível pela URL pública
-- enquanto o anúncio não estiver aprovado (rascunho, em análise, rejeitado).
-- O bucket imovel-fotos é público e o Supabase serve objetos de bucket público
-- sem aplicar RLS, então a policy de SELECT não bastava. Solução:
--
--   (1) Bucket NOVO e PRIVADO `proprietario-fotos` (public = false). Caminho
--       mantido: proprietario/<uid>/<imovel_id>/<uuid>.webp.
--   (2) Escrita (INSERT/UPDATE/DELETE): dono (imóvel dele em rascunho ou
--       rejeitado, mesma regra de 20261231160000) e super_admin.
--   (3) Leitura (SELECT): dono e super_admin. O público NÃO lê por RLS: recebe
--       URL assinada de 15 min gerada no servidor (service_role), somente para
--       anúncios aprovados.
--   (4) Bucket antigo imovel-fotos: owner deixa de escrever no prefixo
--       proprietario/ e a leitura pública deixa de cobrir esse prefixo. Fotos de
--       tenant (qualquer outra pasta) permanecem como estavam.
--
-- Migração dos objetos existentes e remoção das cópias no bucket antigo são
-- feitas por script (Storage API), não por SQL. Ver relatório da PR.
--
-- Idempotente. Aplicação: manual, por ambiente (nunca automática). Ver CLAUDE.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Bucket privado
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'proprietario-fotos',
  'proprietario-fotos',
  false,
  5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 2) Policies do bucket proprietario-fotos
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "proprietario-fotos select" ON storage.objects;
CREATE POLICY "proprietario-fotos select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'proprietario-fotos'
    AND (
      (
        (storage.foldername(name))[1] = 'proprietario'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
      OR public.is_super_admin_safe()
    )
  );

DROP POLICY IF EXISTS "proprietario-fotos insert" ON storage.objects;
CREATE POLICY "proprietario-fotos insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'proprietario-fotos'
    AND (
      public.is_super_admin_safe()
      OR public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
    )
  );

DROP POLICY IF EXISTS "proprietario-fotos update" ON storage.objects;
CREATE POLICY "proprietario-fotos update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'proprietario-fotos'
    AND (
      public.is_super_admin_safe()
      OR public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
    )
  )
  WITH CHECK (
    bucket_id = 'proprietario-fotos'
    AND (
      public.is_super_admin_safe()
      OR public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
    )
  );

DROP POLICY IF EXISTS "proprietario-fotos delete" ON storage.objects;
CREATE POLICY "proprietario-fotos delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'proprietario-fotos'
    AND (
      public.is_super_admin_safe()
      OR public._proprietario_imovel_editavel(public._proprietario_imovel_do_path(name))
    )
  );

-- Nenhuma policy para anon no bucket proprietario-fotos: leitura só por URL assinada.

-- -----------------------------------------------------------------------------
-- 3) Bucket antigo imovel-fotos: owner deixa de escrever no prefixo proprietario/
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "imovel-fotos proprietario write" ON storage.objects;
DROP POLICY IF EXISTS "imovel-fotos proprietario update" ON storage.objects;
DROP POLICY IF EXISTS "imovel-fotos proprietario delete" ON storage.objects;

-- -----------------------------------------------------------------------------
-- 4) Bucket antigo imovel-fotos: leitura pública sem o prefixo proprietario/
--    (fotos de tenant continuam públicas, como antes)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "imovel-fotos public read" ON storage.objects;
CREATE POLICY "imovel-fotos public read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND (storage.foldername(name))[1] IS DISTINCT FROM 'proprietario'
  );
