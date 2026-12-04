-- Плановые позиции новой поставки одним запросом; повторы позиций отсекаются до вызова.
-- $1 — организация.
-- $2 — идентификатор поставки.
-- $3 — позиции (JSON-массив PlannedContainer).
INSERT INTO shipment_items (
    organization_id, shipment_id, container_type_code, container_ownership, planned_quantity
)
SELECT $1::UUID, $2::UUID, item.container_type_code, item.container_ownership, item.planned_quantity
FROM jsonb_to_recordset($3::JSONB)
    AS item(container_type_code TEXT, container_ownership TEXT, planned_quantity INTEGER);
