-- $1 — организация.
-- $2 — идентификатор входящего запроса.
-- $3 — причина отказа в создании поставки.
UPDATE sales_inquiries AS target
SET conversion_error = $3, revision = revision + 1
WHERE organization_id = $1::UUID AND id = $2::UUID AND shipment_id IS NULL
RETURNING sales_inquiry_document(target);
