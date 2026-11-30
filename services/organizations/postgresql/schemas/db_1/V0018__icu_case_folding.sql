-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX organizations_registry_name_idx;
CREATE INDEX organizations_registry_name_idx ON organizations
    ((lower(name COLLATE "und-x-icu") COLLATE "C"), id);

DROP INDEX organizations_registry_search_idx;
CREATE INDEX organizations_registry_search_idx ON organizations
    USING GIN ((lower(name COLLATE "und-x-icu") COLLATE "C") public.gin_trgm_ops);

DROP INDEX user_profiles_registry_name_idx;
CREATE INDEX user_profiles_registry_name_idx ON user_profiles
    ((lower(display_name COLLATE "und-x-icu") COLLATE "C"));
