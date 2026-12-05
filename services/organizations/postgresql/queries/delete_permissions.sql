-- $1 — коды удалённых прав, уже убранные из назначений.
DELETE FROM permissions
WHERE code = ANY($1::TEXT[]);
