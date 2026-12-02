-- $1 — организация.
-- $2 — идентификатор запроса ставок.
-- Текущая редакция — последняя.
SELECT document FROM sales_rfqs
WHERE organization_id = $1::UUID AND id = $2::UUID
ORDER BY revision DESC LIMIT 1;
