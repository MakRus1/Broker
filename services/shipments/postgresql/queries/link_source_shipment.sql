-- $1 — организация.
-- $2 — сервис-источник.
-- $3 — тип источника.
-- $4 — UUID источника сервисной команды.
-- $5 — ключ идемпотентности ручного создания.
-- $6 — идентификатор поставки.
-- Источник занят claim_source_shipment в этой же транзакции.
UPDATE shipment_sources
SET shipment_id = $6::UUID
WHERE organization_id = $1::UUID AND producer = $2 AND source_type = $3
    AND (source_id = $4::UUID OR manual_idempotency_key = $5);
