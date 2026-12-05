-- Новая редакция позиции после создания перевозок по ней.
-- $1 — организация.
-- $2 — идентификатор позиции контейнерного плана.
UPDATE shipment_items
SET revision = revision + 1
WHERE organization_id = $1::UUID AND id = $2::UUID
RETURNING ROW(
    id,
    revision,
    shipment_id,
    container_type_code,
    container_ownership,
    planned_quantity::BIGINT
)::public.shipment_item_v1;
