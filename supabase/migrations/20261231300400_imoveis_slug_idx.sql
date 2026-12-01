-- Busca de imóvel por slug (páginas /imovel/$slug). A única constraint existente é
-- UNIQUE (tenant_id, slug), que não atende consultas só por slug. Índice simples,
-- sem CONCURRENTLY, pois a migration roda dentro de transação.
CREATE INDEX IF NOT EXISTS imoveis_slug_idx ON public.imoveis (slug);
