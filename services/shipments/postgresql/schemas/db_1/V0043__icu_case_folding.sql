-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX shipments_registry_search_idx;
CREATE INDEX shipments_registry_search_idx ON shipments USING GIN (
    (lower(number COLLATE "und-x-icu") COLLATE "C") public.gin_trgm_ops,
    (lower(COALESCE(cargo_description, '') COLLATE "und-x-icu") COLLATE "C") public.gin_trgm_ops
);

DROP INDEX shipments_registry_number_idx;
CREATE INDEX shipments_registry_number_idx ON shipments
    (organization_id, (lower(number COLLATE "und-x-icu") COLLATE public.registry_number_order), id);
