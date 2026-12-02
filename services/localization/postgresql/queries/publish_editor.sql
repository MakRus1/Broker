-- $1 — область каталога (global или идентификатор организации).
UPDATE localization_editor
SET version = version + 1, published_revision = published_revision + 1, draft = NULL
WHERE scope = $1
RETURNING scope, version, published_revision, draft;
