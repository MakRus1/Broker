SELECT
    ROW(
        transportations.id,
        transportations.revision,
        transportations.shipment_id,
        transportations.item_id,
        transportations.container_type_code,
        transportations.container_ownership,
        transportations.container_number,
        transportations.type,
        transportations.hazardous,
        transportations.route_segments,
        transportations.container_iso_code
    )::public.transportation_v1 AS transportation,
    {sort_key} AS sort_key
FROM transportations
JOIN shipments AS shipment
    ON shipment.organization_id = transportations.organization_id
    AND shipment.id = transportations.shipment_id
WHERE {where}
ORDER BY {order_by}
LIMIT {limit};
