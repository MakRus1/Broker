-- Изменение плана контейнеров повышает только редакцию плана, не поставки.
-- $1 — организация.
-- $2 — идентификатор поставки.
UPDATE shipments
SET plan_revision = plan_revision + 1
WHERE organization_id = $1::UUID AND id = $2::UUID;
