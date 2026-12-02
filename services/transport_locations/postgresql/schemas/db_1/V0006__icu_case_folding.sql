-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX route_locations_registry_name_idx;
CREATE INDEX route_locations_registry_name_idx ON route_locations
    (kind, (lower(name COLLATE "und-x-icu") COLLATE "C"), id) WHERE NOT archived;

DROP INDEX route_locations_registry_search_idx;
CREATE INDEX route_locations_registry_search_idx ON route_locations USING GIN (
    (lower((name || ' ' || COALESCE(code, '') || ' ' || COALESCE(search_terms, '')) COLLATE "und-x-icu")
        COLLATE "C") public.gin_trgm_ops
) WHERE NOT archived;

DROP INDEX railway_stations_registry_name_idx;
CREATE INDEX railway_stations_registry_name_idx ON railway_stations
    ((lower(name COLLATE "und-x-icu") COLLATE "C"), id) WHERE NOT archived;

DROP INDEX railway_stations_search_v2_idx;
CREATE INDEX railway_stations_search_v2_idx ON railway_stations USING GIN (
    (lower((name || ' ' || coalesce(esr_code, '') || ' ' || coalesce(uic_code, '') || ' ' || search_terms)
        COLLATE "und-x-icu") COLLATE "C") public.gin_trgm_ops
) WHERE NOT archived;
