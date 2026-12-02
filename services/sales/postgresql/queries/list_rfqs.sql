-- $1 — организация.
-- $2 — идентификатор входящего запроса.
-- Последние редакции запросов ставок входящего запроса.
SELECT document FROM (
    SELECT DISTINCT ON (id) id, document FROM sales_rfqs
    WHERE organization_id = $1::UUID AND inquiry_id = $2::UUID
    ORDER BY id, revision DESC
) AS current
ORDER BY id LIMIT 100;
