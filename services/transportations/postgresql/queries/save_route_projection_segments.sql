-- $1 — организация.
-- $2 — идентификатор поставки.
-- $3 — участки маршрута поставки (JSON-массив ProjectedRouteSegment).
INSERT INTO shipment_route_segments (organization_id, shipment_id, id, mode, document)
SELECT $1::UUID, $2::UUID, (segment ->> 'id')::UUID, segment ->> 'type', segment
FROM jsonb_array_elements($3::JSONB) AS segment;
