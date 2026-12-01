-- Поставка позиции: план блокируется раньше позиции, в том же порядке, что при добавлении.
-- $1 — организация.
-- $2 — идентификатор позиции.
SELECT shipment_id
FROM shipment_items
WHERE organization_id = $1::UUID AND id = $2::UUID;
