-- change_log v2 (libs/audit/postgresql/schema.sql): сущности, в историю которых тоже
-- попадает запись (Record, related).
ALTER TABLE change_log ADD COLUMN related_ids UUID[] NOT NULL DEFAULT '{}';
CREATE INDEX change_log_related_idx ON change_log USING GIN (related_ids);
