-- $1 — организация.
-- $2 — идентификатор позиции контейнерного плана.
-- $3 — новое плановое количество контейнеров.
UPDATE shipment_items
SET
    planned_quantity = $3,
    revision = revision + 1
WHERE organization_id = $1::UUID AND id = $2::UUID
RETURNING id;
