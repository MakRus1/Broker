-- Перевозки поставки по текущему участку: последнему по порядку участку с фактом.
-- segment_id NULL — фактов нет или последний такой участок завершён прибытием.
-- $1 — организация.
-- $2 — поставка.
SELECT CASE WHEN latest.arrived THEN NULL ELSE latest.segment_id END AS segment_id,
    count(*)::BIGINT AS quantity
FROM transportations AS transportation
LEFT JOIN LATERAL (
    SELECT execution.segment_id, execution.data ? 'actual_arrival_at' AS arrived
    FROM route_segment_executions AS execution
    JOIN route_segments AS segment
        ON segment.organization_id = execution.organization_id
       AND segment.shipment_id = execution.shipment_id
       AND segment.id = execution.segment_id
    WHERE execution.organization_id = transportation.organization_id
      AND execution.transportation_id = transportation.id
      AND (execution.data ? 'actual_departure_at' OR execution.data ? 'actual_arrival_at')
    ORDER BY segment.position DESC
    LIMIT 1
) AS latest ON TRUE
WHERE transportation.organization_id = $1::UUID AND transportation.shipment_id = $2::UUID
GROUP BY 1;
