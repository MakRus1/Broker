-- $1 — организация.
-- $2 — идентификатор предложения.
-- $3 — номер редакции.
SELECT document FROM sales_proposals
WHERE organization_id = $1::UUID AND id = $2::UUID AND revision = $3::BIGINT;
