-- Locação — Frente C: vistoria com checklist por ambiente e fotos.
--
-- 1) locacao_vistorias.itens (jsonb): checklist da vistoria. Cada elemento é
--    { id, ambiente, item, estado ('bom' | 'regular' | 'ruim'), observacao, fotos[] }
--    onde fotos[] guarda caminhos do bucket 'locacao-vistorias' (nunca URL).
--    Coluna aditiva com default '[]': nenhuma linha existente é afetada.
--
-- 2) Bucket 'locacao-vistorias' PRIVADO + políticas em storage.objects.
--    Path das fotos: {tenant_id}/{contrato_id}/{uuid}.{ext}. A leitura no
--    cliente é feita só por URL assinada temporária (15 min).
--
-- ============================================================================
-- ATENÇÃO — PRODUÇÃO
-- ============================================================================
-- Esta migração NÃO é aplicada automaticamente em produção (ver CLAUDE.md,
-- fluxo de migrations). Quando for aplicada manualmente no Postgres self-hosted
-- da VPS, as políticas de Storage (storage.buckets / storage.objects) precisam
-- ser conferidas à parte: já houve bug real de upload/leitura de bucket
-- porque a política não foi aplicada em produção (drift histórico entre
-- migrations do repo e o schema de produção).
-- Checklist ao aplicar em produção:
--   [ ] transação única (BEGIN ... COMMIT)
--   [ ] SELECT itens FROM locacao_vistorias LIMIT 1;  (coluna existe, default '[]')
--   [ ] SELECT id, public FROM storage.buckets WHERE id = 'locacao-vistorias';
--   [ ] SELECT policyname FROM pg_policies WHERE tablename = 'objects'
--         AND policyname LIKE 'locacao-vistorias%';   (4 políticas)
-- ============================================================================

-- 1) Checklist por ambiente
ALTER TABLE public.locacao_vistorias
  ADD COLUMN IF NOT EXISTS itens jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2) Bucket privado (fotos de vistoria: dados de imóvel e, eventualmente,
--    de pessoas que aparecem nas imagens — nunca público).
INSERT INTO storage.buckets (id, name, public)
VALUES ('locacao-vistorias', 'locacao-vistorias', false)
ON CONFLICT (id) DO NOTHING;

-- 3) Políticas por tenant: a primeira pasta do path é o tenant_id e só
--    membros desse tenant leem/escrevem. Mesmo padrão de 'contrato-documentos'
--    (migration 20260728210000).
DROP POLICY IF EXISTS "locacao-vistorias member read" ON storage.objects;
CREATE POLICY "locacao-vistorias member read"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'locacao-vistorias'
    AND is_member_of_tenant(auth.uid(), ((storage.foldername(name))[1])::uuid));

DROP POLICY IF EXISTS "locacao-vistorias member write" ON storage.objects;
CREATE POLICY "locacao-vistorias member write"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'locacao-vistorias'
    AND is_member_of_tenant(auth.uid(), ((storage.foldername(name))[1])::uuid));

DROP POLICY IF EXISTS "locacao-vistorias member update" ON storage.objects;
CREATE POLICY "locacao-vistorias member update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'locacao-vistorias'
    AND is_member_of_tenant(auth.uid(), ((storage.foldername(name))[1])::uuid));

DROP POLICY IF EXISTS "locacao-vistorias member delete" ON storage.objects;
CREATE POLICY "locacao-vistorias member delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'locacao-vistorias'
    AND is_member_of_tenant(auth.uid(), ((storage.foldername(name))[1])::uuid));
