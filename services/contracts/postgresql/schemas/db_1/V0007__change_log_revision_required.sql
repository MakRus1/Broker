-- Редакция в истории обязательна: каждая запись журнала относится к редакции сущности.
-- Старым записям без редакции она берётся из сохранённого снимка, а если её нет и там —
-- из порядкового номера записи в истории сущности.
UPDATE change_log AS entry
SET revision = COALESCE((entry.snapshot ->> 'revision')::BIGINT, numbered.position)
FROM (
    SELECT id, row_number() OVER (PARTITION BY organization_id, entity, entity_id ORDER BY id) AS position
    FROM change_log
) AS numbered
WHERE entry.id = numbered.id
  AND entry.revision IS NULL;

ALTER TABLE change_log ALTER COLUMN revision SET NOT NULL;
