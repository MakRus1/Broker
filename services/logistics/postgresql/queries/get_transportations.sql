-- Перевозки с маршрутом и условиями перевозки поставки в порядке создания.
-- $1 — организация.
-- $2 — идентификаторы перевозок.
SELECT ROW(
    transportation.id,
    transportation.revision,
    transportation.shipment_id,
    transportation.item_id,
    transportation.container_type_code,
    transportation.container_ownership,
    transportation.container_number,
    transportation.type,
    transportation.hazardous,
    transportation.container_iso_code,
    shipment.incoterms,
    shipment.carriage_terms,
    shipment.loading,
    public.transportation_route(transportation.organization_id, transportation.shipment_id, transportation.id)
)::public.transportation_v1
FROM transportations AS transportation
JOIN shipments AS shipment
    ON shipment.organization_id = transportation.organization_id
   AND shipment.id = transportation.shipment_id
WHERE transportation.organization_id = $1::UUID AND transportation.id = ANY($2::UUID[])
ORDER BY transportation.number;
