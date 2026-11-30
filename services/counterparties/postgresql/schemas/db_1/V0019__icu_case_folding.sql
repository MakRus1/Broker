-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX counterparties_registry_name_idx;
CREATE INDEX counterparties_registry_name_idx ON counterparties
    (organization_id, (lower(name COLLATE "und-x-icu") COLLATE "C"), id);

DROP INDEX counterparties_registry_search_idx;
CREATE INDEX counterparties_registry_search_idx ON counterparties USING GIN (
    (lower((name || ' ' || COALESCE(legal_name, '') || ' ' || COALESCE(tax_id, '')) COLLATE "und-x-icu")
        COLLATE "C") public.gin_trgm_ops
);
