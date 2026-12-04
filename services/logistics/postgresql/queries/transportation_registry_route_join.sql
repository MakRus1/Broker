JOIN shipments AS route_shipment
    ON route_shipment.organization_id = {owner}.organization_id
   AND route_shipment.id = {owner}.shipment_id
CROSS JOIN LATERAL unnest(route_shipment.route_segments) AS shared
LEFT JOIN LATERAL jsonb_array_elements({owner}.route_segments) AS local(document)
    ON (local.document ->> 'id')::UUID = shared.id
