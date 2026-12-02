-- $1 — организация.
-- $2 — запрос ставок в JSON (первая редакция).
-- Пустой результат — запрос ставок с таким id уже есть.
INSERT INTO sales_rfqs (organization_id, id, inquiry_id, revision, document)
VALUES ($1::UUID, ($2->'input'->>'id')::UUID, ($2->'input'->>'inquiry_id')::UUID,
    ($2->>'revision')::BIGINT, $2::JSONB)
ON CONFLICT DO NOTHING
RETURNING id;
