-- $1 — имена конфигов, изменённых или удалённых в редакции.
-- $2 — номер редакции снимка.
INSERT INTO config_versions(name, revision)
SELECT name, $2 FROM unnest($1::TEXT[]) AS name
ON CONFLICT (name) DO UPDATE SET revision = EXCLUDED.revision;
