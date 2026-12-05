-- Данные перевозки по участку маршрута поставки в новой редакции перевозки.
-- $1 — организация.
-- $2 — перевозка.
-- $3 — ожидаемая редакция перевозки.
-- $4 — участок маршрута поставки.
-- $5 — тип участка, по которому записаны данные.
-- $6 — данные перевозки по участку.
-- Пусто, если редакция не совпала. Участок, удалённый или изменённый в поставке,
-- отклоняет внешний ключ.
WITH transportation AS (
    UPDATE transportations
    SET revision = revision + 1
    WHERE organization_id = $1::UUID AND id = $2::UUID AND revision = $3
    RETURNING organization_id, shipment_id, id
)
INSERT INTO route_segment_executions (organization_id, shipment_id, transportation_id, segment_id, type, data)
SELECT organization_id, shipment_id, id, $4::UUID, $5, $6::JSONB
FROM transportation
ON CONFLICT (organization_id, transportation_id, segment_id)
    DO UPDATE SET type = EXCLUDED.type, data = EXCLUDED.data
RETURNING TRUE;
