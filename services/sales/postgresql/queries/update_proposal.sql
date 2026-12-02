-- $1 — организация.
-- $2 — предложение в JSON (новая редакция).
-- $3 — ожидаемая текущая редакция.
-- Пустой результат — текущая редакция другая или предложение другого входящего запроса.
UPDATE sales_proposals
SET revision = ($2->>'revision')::BIGINT, status = $2->>'status', document = $2::JSONB
WHERE organization_id = $1::UUID AND id = ($2->'input'->>'id')::UUID
    AND inquiry_id = ($2->'input'->>'inquiry_id')::UUID AND revision = $3::BIGINT
RETURNING id;
