-- Блокировка плана контейнеров поставки перед его изменением.
-- $1 — организация.
-- $2 — идентификатор поставки.
SELECT customer_id, plan_revision
FROM shipments
WHERE organization_id = $1::UUID AND id = $2::UUID
FOR UPDATE;
