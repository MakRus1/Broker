-- $1 — организация.
-- $2 — идентификатор поставки.
-- $3 — идентификатор позиции контейнерного плана.
-- $4 — идентификатор операции пакетного создания.
-- $5 — количество перевозок; порядковые номера с 1 по $5.
-- $6 — код типа контейнера.
-- $7 — принадлежность контейнера.
WITH inserted AS (
    INSERT INTO transportations (
        organization_id, shipment_id, item_id, operation_id, ordinal, container_type_code, container_ownership
    )
    SELECT $1::UUID, $2::UUID, $3::UUID, $4::UUID, ordinal, $6, $7
    FROM generate_series(1, $5::BIGINT) AS ordinal
    RETURNING id, ordinal
)
SELECT id FROM inserted ORDER BY ordinal;
