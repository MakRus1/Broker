-- Редакция плана контейнеров поставки.
-- $1 — организация.
-- $2 — идентификатор поставки.
SELECT plan_revision
FROM shipments
WHERE organization_id = $1::UUID AND id = $2::UUID;
