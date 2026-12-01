-- Ключ идемпотентности занимается одной вставкой в начале транзакции, а результат
-- записывается в ней же после изменения данных. Снаружи строка без результата не видна:
-- она появляется только вместе с результатом при фиксации транзакции.
ALTER TABLE idempotent_results ALTER COLUMN result DROP NOT NULL;
ALTER TABLE shipment_sources ALTER COLUMN shipment_id DROP NOT NULL;
