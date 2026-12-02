-- $1 — организация.
-- $2 — идентификатор предложения.
-- $3 — номер редакции.
SELECT snapshot FROM sales_proposal_revisions
WHERE organization_id = $1::UUID AND id = $2::UUID AND revision = $3::BIGINT;
