SELECT ({key})::TEXT AS value, COALESCE(MIN(({label})::TEXT), '') AS label
FROM route_segment_executions AS local
WHERE {where}
GROUP BY {key}
ORDER BY {key}
LIMIT {limit};
