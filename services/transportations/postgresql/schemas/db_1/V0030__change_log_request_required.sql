-- Запрос в change_log обязателен у всех записей (libs/audit/postgresql/schema.sql).
-- Записи, перенесённые из business_audit, всегда содержали запрос; '{}' — страховка.
UPDATE change_log SET request = '{}'::JSONB WHERE request IS NULL;
ALTER TABLE change_log ALTER COLUMN request SET NOT NULL;
