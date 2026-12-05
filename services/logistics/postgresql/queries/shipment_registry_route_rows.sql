SELECT 1
FROM route_segments AS leg
WHERE leg.organization_id = shipments.organization_id
  AND leg.shipment_id = shipments.id
  AND ({where})
