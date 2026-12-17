-- $1 — организация.
-- $2 — идентификатор входящего запроса.
-- $3 — идентификатор созданной поставки.
-- $4 — ошибка переноса начислений, если Finance отклонил импорт.
UPDATE sales_inquiries AS target
SET shipment_id = $3::UUID, conversion_error = $4::TEXT, revision = revision + 1
WHERE organization_id = $1::UUID AND id = $2::UUID AND shipment_id IS NULL
RETURNING sales_inquiry_document(target);
