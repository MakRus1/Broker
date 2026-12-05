-- $1 — организация.
-- $2 — идентификатор поставки.
-- $3 — идентификатор плановой позиции.
-- $4 — количество перевозок.
-- $5 — код типа контейнера.
-- $6 — принадлежность контейнера.
-- Возвращает идентификаторы созданных перевозок в порядке создания.
WITH inserted AS (
    INSERT INTO transportations (organization_id, shipment_id, item_id, container_type_code, container_ownership)
    SELECT $1::UUID, $2::UUID, $3::UUID, $5, $6
    FROM generate_series(1, $4::BIGINT)
    RETURNING id, number
)
SELECT id FROM inserted ORDER BY number;
