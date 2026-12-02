-- $1 — организация.
-- $2 — снимок запроса ставок в JSON.
-- $3 — ожидаемая редакция при обновлении.
-- Вместе с запросом ставок сохраняется его редакция: на неё ссылаются котировки предложений.
WITH saved AS (
    INSERT INTO sales_rfqs (organization_id, id, inquiry_id, revision, document)
    VALUES ($1::UUID, ($2->'input'->>'id')::UUID, ($2->'input'->>'inquiry_id')::UUID,
        ($2->>'revision')::BIGINT, $2::JSONB)
    ON CONFLICT (organization_id, id) DO UPDATE
    SET revision = EXCLUDED.revision, document = EXCLUDED.document
    WHERE sales_rfqs.revision = $3::BIGINT
        AND sales_rfqs.inquiry_id = EXCLUDED.inquiry_id
    RETURNING organization_id, id, revision, document
), revision AS (
    INSERT INTO sales_rfq_revisions (organization_id, id, revision, snapshot)
    SELECT organization_id, id, revision, document FROM saved
)
SELECT id FROM saved;
