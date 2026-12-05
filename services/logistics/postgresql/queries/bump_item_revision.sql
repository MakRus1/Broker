-- Новая редакция позиции после создания перевозок по ней.
-- $1 — организация.
-- $2 — идентификатор позиции контейнерного плана.
UPDATE shipment_items
SET revision = revision + 1
WHERE organization_id = $1::UUID AND id = $2::UUID
RETURNING id;
