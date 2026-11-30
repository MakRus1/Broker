-- Изменение одной сущности может касаться других: оплата платежом меняет историю счёта,
-- включение услуги в счёт — историю услуги. related_ids — сущности, в историю которых
-- попадает запись.
ALTER TABLE change_log ADD COLUMN related_ids UUID[] NOT NULL DEFAULT '{}';
CREATE INDEX change_log_related_idx ON change_log USING GIN (related_ids);
