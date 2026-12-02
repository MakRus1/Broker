-- $1 — организация.
-- $2 — предложение в JSON (первая редакция).
-- Пустой результат — предложение с таким id уже есть.
INSERT INTO sales_proposals (organization_id, inquiry_id, id, revision, status, document)
VALUES ($1::UUID, ($2->'input'->>'inquiry_id')::UUID, ($2->'input'->>'id')::UUID,
    ($2->>'revision')::BIGINT, $2->>'status', $2::JSONB)
ON CONFLICT DO NOTHING
RETURNING id;
