-- $1 — организация.
-- $2 — идентификатор поставки.
SELECT revision, public.shipment_route(organization_id, id) AS route_segments
FROM shipments
WHERE organization_id = $1::UUID AND id = $2::UUID;
