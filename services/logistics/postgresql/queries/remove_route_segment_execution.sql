-- Перевозка больше не хранит данных по участку: строка исполнения удаляется,
-- и участок снова можно убрать из маршрута поставки.
-- $1 — организация.
-- $2 — перевозка.
-- $3 — ожидаемая редакция перевозки.
-- $4 — участок маршрута поставки.
-- Пусто, если редакция не совпала.
WITH transportation AS (
    UPDATE transportations
    SET revision = revision + 1
    WHERE organization_id = $1::UUID AND id = $2::UUID AND revision = $3
    RETURNING organization_id, id
), removed AS (
    DELETE FROM route_segment_executions AS execution
    USING transportation
    WHERE execution.organization_id = transportation.organization_id
      AND execution.transportation_id = transportation.id
      AND execution.segment_id = $4::UUID
)
SELECT TRUE FROM transportation;
