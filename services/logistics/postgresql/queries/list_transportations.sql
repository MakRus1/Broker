SELECT
    ROW(
        transportations.id,
        transportations.revision,
        transportations.shipment_id,
        item_id,
        container_type_code,
        container_ownership,
        container_number,
        type,
        hazardous,
        route_segments,
        container_iso_code
    )::public.transportation_v1 AS transportation,
    {sort_key} AS sort_key
FROM transportations
JOIN shipments AS shipment
    ON shipment.organization_id = transportations.organization_id
    AND shipment.id = transportations.shipment_id
WHERE {where}
ORDER BY {order_by}
LIMIT {limit};
