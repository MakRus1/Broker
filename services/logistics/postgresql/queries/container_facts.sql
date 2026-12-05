-- $1 — организация.
-- $2 — идентификатор поставки.
-- Созданные контейнерные перевозки поставки по типу и принадлежности контейнера.
SELECT ROW(container_type_code, container_ownership, COUNT(*))::public.container_fact_v1
FROM transportations
WHERE organization_id = $1::UUID AND shipment_id = $2::UUID AND type = 'container'
GROUP BY container_type_code, container_ownership
ORDER BY container_type_code NULLS LAST, container_ownership NULLS LAST;
