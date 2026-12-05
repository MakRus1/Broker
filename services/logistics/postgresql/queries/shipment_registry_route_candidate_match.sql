SELECT 1
FROM shipments
JOIN route_segments AS leg
    ON leg.organization_id = shipments.organization_id
   AND leg.shipment_id = shipments.id
WHERE shipments.organization_id = candidate.organization_id
  AND ({key}) = candidate.value
  AND ({where})
