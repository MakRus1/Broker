-- $1 — организация.
-- $2 — идентификатор входящего запроса.
SELECT sales_inquiry_document(value)
FROM sales_inquiries AS value
WHERE organization_id = $1::UUID AND id = $2::UUID
FOR UPDATE;
