-- Маршрут поставки целиком: участки обновляются по ID, отсутствующие удаляются,
-- порядок берётся из списка. Удаление участка с исполнением перевозки или смену его
-- типа отклоняет внешний ключ исполнения.
-- $1 — организация.
-- $2 — поставка.
-- $3 — участки в порядке следования.
WITH input AS (
    SELECT segment.id, segment.type, segment.sea, segment.air, segment.plan,
        (segment.ordinal - 1)::INTEGER AS position
    FROM unnest($3::public.shipment_route_segment_v1[]) WITH ORDINALITY
        AS segment(id, type, sea, air, plan, ordinal)
), removed AS (
    DELETE FROM route_segments AS stored
    WHERE stored.organization_id = $1::UUID
      AND stored.shipment_id = $2::UUID
      AND stored.id NOT IN (SELECT id FROM input)
)
INSERT INTO route_segments (organization_id, shipment_id, id, position, type, plan, sea, air)
SELECT $1::UUID, $2::UUID, id, position, type, plan, sea, air
FROM input
ON CONFLICT (organization_id, shipment_id, id) DO UPDATE
SET position = EXCLUDED.position,
    type = EXCLUDED.type,
    plan = EXCLUDED.plan,
    sea = EXCLUDED.sea,
    air = EXCLUDED.air;
