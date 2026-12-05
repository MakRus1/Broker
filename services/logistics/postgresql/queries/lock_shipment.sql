-- Блокировка поставки перед изменением карточки; карточку читает get_shipment.
-- $1 — организация.
-- $2 — идентификатор поставки.
SELECT id
FROM shipments
WHERE organization_id = $1::UUID AND id = $2::UUID
FOR UPDATE;
