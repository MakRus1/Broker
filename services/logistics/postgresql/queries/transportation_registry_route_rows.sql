SELECT 1
FROM {source} AS {owner}
{route_join}
WHERE {owner}.organization_id = transportations.organization_id
  AND {owner}.{id} = transportations.id
  AND ({where})
