-- $1 — организация.
-- $2 — снимок предложения в JSON.
-- $3 — ожидаемая редакция (0 для создания).
-- Вместе с предложением сохраняется его редакция: на неё ссылаются согласованный запрос и
-- «Открыть версию».
WITH saved AS (
    INSERT INTO sales_proposals (organization_id, inquiry_id, id, revision, status, document)
    SELECT $1::UUID, ($2->'input'->>'inquiry_id')::UUID, ($2->'input'->>'id')::UUID,
        ($2->>'revision')::BIGINT, $2->>'status', $2::JSONB
    WHERE $3::BIGINT = 0
    ON CONFLICT (organization_id, id) DO NOTHING
    RETURNING organization_id, id, revision, document
), revision AS (
    INSERT INTO sales_proposal_revisions (organization_id, id, revision, snapshot)
    SELECT organization_id, id, revision, document FROM saved
)
SELECT id FROM saved;
