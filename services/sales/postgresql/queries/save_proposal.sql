-- $1 — организация.
-- $2 — снимок новой редакции предложения в JSON.
-- $3 — ожидаемая текущая редакция (0 для создания).
-- Редакция добавляется, только если текущая — $3: следующую редакцию уже кто-то добавил,
-- значит, это конфликт ключа (пустой результат).
INSERT INTO sales_proposals (organization_id, inquiry_id, id, revision, status, document)
SELECT $1::UUID, ($2->'input'->>'inquiry_id')::UUID, ($2->'input'->>'id')::UUID,
    ($2->>'revision')::BIGINT, $2->>'status', $2::JSONB
WHERE $3::BIGINT = 0 OR EXISTS (
    SELECT 1 FROM sales_proposals
    WHERE organization_id = $1::UUID AND id = ($2->'input'->>'id')::UUID
        AND inquiry_id = ($2->'input'->>'inquiry_id')::UUID AND revision = $3::BIGINT
)
ON CONFLICT (organization_id, id, revision) DO NOTHING
RETURNING id;
