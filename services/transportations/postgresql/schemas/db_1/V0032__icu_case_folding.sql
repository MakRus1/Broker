-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX transportations_registry_search_idx;
CREATE INDEX transportations_registry_search_idx ON transportations USING GIN (
    (lower(COALESCE(container_number, '') COLLATE "und-x-icu") COLLATE "C") public.gin_trgm_ops
);

DROP INDEX transportations_registry_number_idx;
CREATE INDEX transportations_registry_number_idx ON transportations (
    organization_id,
    (lower(COALESCE(container_number, '') COLLATE "und-x-icu") COLLATE public.registry_number_order),
    id
);
