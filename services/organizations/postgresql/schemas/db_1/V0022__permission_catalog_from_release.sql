-- Каталог прав состоит из каталогов сервисов. Деплой сервиса заменяет только его права.
-- Право, которого нет в каталоге релиза сервиса, получает removed_at и перестаёт
-- действовать; назначения ролям сохраняются до фоновой очистки, чтобы повторный деплой
-- вернул доступ без повторной выдачи.
CREATE TABLE permissions (
    code TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    name TEXT NOT NULL,
    group_name TEXT NOT NULL,
    scope TEXT NOT NULL CHECK (scope IN ('organization', 'platform', 'service')),
    requires TEXT[] NOT NULL,
    removed_at TIMESTAMPTZ
);

CREATE INDEX permissions_owner_idx ON permissions (owner);
CREATE INDEX permissions_removed_at_idx ON permissions (removed_at)
WHERE removed_at IS NOT NULL;

-- Права действующих релизов переносятся с прежним модулем как владельцем; первый деплой
-- сервиса заменит владельца, если права переехали в другой сервис.
INSERT INTO permissions (code, owner, name, group_name, scope, requires)
SELECT catalog.code, split_part(catalog.code, '.', 1), catalog.name, catalog.group_name,
    catalog.scope, catalog.requires
FROM permission_catalog AS catalog;

-- Столбцы представления не меняются: effective_memberships и запросы читают его как раньше.
CREATE OR REPLACE VIEW permission_catalog AS
SELECT code, name, group_name, scope, requires
FROM permissions
WHERE removed_at IS NULL;

DROP TABLE permission_releases;
