SELECT ({key})::TEXT AS value, COALESCE(MIN(({label})::TEXT), '') AS label
FROM transportations
JOIN shipments AS shipment
    ON shipment.organization_id = transportations.organization_id
    AND shipment.id = transportations.shipment_id
{facet_join}
WHERE {where}
GROUP BY {key}
ORDER BY {key}
LIMIT {limit};
