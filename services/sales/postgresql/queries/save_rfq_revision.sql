-- $1 — организация.
-- $2 — снимок сохранённого запроса ставок в JSON.
INSERT INTO sales_rfq_revisions (organization_id, id, revision, snapshot)
VALUES ($1::UUID, ($2->'input'->>'id')::UUID, ($2->>'revision')::BIGINT, $2::JSONB);
