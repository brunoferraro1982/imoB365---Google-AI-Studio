-- Storage imovel-fotos: leitura via API/listagem de fotos PF restrita.
--
-- Problema: a policy "imovel-fotos public read" liberava SELECT do bucket inteiro
-- para anon, inclusive as fotos de anúncios do proprietário (proprietario/<uid>/...)
-- em rascunho, em análise ou rejeitados. Qualquer visitante conseguia LISTAR essas
-- pastas e baixar os objetos pela API.
--
-- Esta migration restringe SELECT em objetos de proprietário:
--   * fotos de imóvel com publicado = true, status = 'ativo' e moderacao 'aprovado';
--   * o próprio dono (proprietario/<auth.uid()>/...);
--   * super_admin.
-- Fotos de tenant (qualquer outra pasta) continuam públicas, como antes.
--
-- LIMITAÇÃO CONHECIDA (não resolvida aqui): o endpoint público de objetos de bucket
-- público (/storage/v1/object/public/imovel-fotos/...) NÃO aplica RLS. Enquanto o
-- bucket for público, quem souber a URL exata de uma foto de rascunho ainda a
-- acessa. Esta policy fecha listagem e leitura pela API autenticada/anon, mas não o
-- endereço direto. O fechamento completo exige bucket privado para fotos PF e URLs
-- assinadas de 15 min geradas para anúncios aprovados (ver relatório da PR).

DROP POLICY IF EXISTS "imovel-fotos public read" ON storage.objects;

CREATE POLICY "imovel-fotos public read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND (
      (storage.foldername(name))[1] IS DISTINCT FROM 'proprietario'
      OR EXISTS (
        -- Comparação em texto: anon não tem EXECUTE em _uuid_seguro (um cast que falha
        -- derrubaria a listagem do bucket inteiro para visitantes).
        SELECT 1 FROM public.imoveis i
         WHERE i.id::text = (storage.foldername(name))[3]
           AND i.publicado = true
           AND i.status = 'ativo'::imovel_status
           AND i.moderacao_status = 'aprovado'
      )
      OR (
        (storage.foldername(name))[2] = auth.uid()::text
        AND (storage.foldername(name))[1] = 'proprietario'
      )
    )
  );

-- super_admin: policy separada, só para authenticated. has_role não tem EXECUTE para
-- anon, e o Postgres checa esse privilégio no planejamento, mesmo dentro de CASE.
DROP POLICY IF EXISTS "imovel-fotos super_admin read" ON storage.objects;

CREATE POLICY "imovel-fotos super_admin read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'imovel-fotos'
    AND public.has_role(auth.uid(), 'super_admin'::app_role)
  );
