-- $1 — сервис, который объявляет права.
-- $2 — права каталога релиза сервиса в JSON: code, name, group, scope, requires.
-- Вернувшееся право снова действует: removed_at сбрасывается. Право, переехавшее
-- в другой сервис, получает нового владельца.
INSERT INTO permissions (code, owner, name, group_name, scope, requires)
SELECT
    entry->>'code',
    $1,
    entry->>'name',
    entry->>'group',
    entry->>'scope',
    ARRAY(SELECT jsonb_array_elements_text(entry->'requires'))
FROM jsonb_array_elements($2::JSONB) AS entry
ON CONFLICT (code) DO UPDATE
SET owner = EXCLUDED.owner,
    name = EXCLUDED.name,
    group_name = EXCLUDED.group_name,
    scope = EXCLUDED.scope,
    requires = EXCLUDED.requires,
    removed_at = NULL;
