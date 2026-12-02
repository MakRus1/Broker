-- $1 — организация.
-- $2 — снимок сохранённого предложения в JSON.
INSERT INTO sales_proposal_revisions (organization_id, id, revision, snapshot)
VALUES ($1::UUID, ($2->'input'->>'id')::UUID, ($2->>'revision')::BIGINT, $2::JSONB);
