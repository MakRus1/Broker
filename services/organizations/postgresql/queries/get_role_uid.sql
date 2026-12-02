-- $1 — организация.
-- $2 — идентификатор роли.
-- Ключ роли в журнале изменений.
SELECT uid FROM organization_roles WHERE organization_id = $1::UUID AND id = $2;
