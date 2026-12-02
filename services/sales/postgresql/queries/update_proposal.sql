-- $1 — организация.
-- $2 — снимок предложения в JSON.
-- $3 — ожидаемая редакция.
-- Вместе с предложением сохраняется его новая редакция.
WITH saved AS (
    UPDATE sales_proposals
    SET document = $2::JSONB, revision = ($2->>'revision')::BIGINT, status = $2->>'status'
    WHERE organization_id = $1::UUID AND id = ($2->'input'->>'id')::UUID
        AND inquiry_id = ($2->'input'->>'inquiry_id')::UUID AND revision = $3::BIGINT
    RETURNING organization_id, id, revision, document
), revision AS (
    INSERT INTO sales_proposal_revisions (organization_id, id, revision, snapshot)
    SELECT organization_id, id, revision, document FROM saved
)
SELECT id FROM saved;
