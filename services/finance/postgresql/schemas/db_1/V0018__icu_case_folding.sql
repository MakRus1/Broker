-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX financial_labels_name_idx;
CREATE INDEX financial_labels_name_idx ON financial_labels
    (organization_id, (lower(name COLLATE "und-x-icu") COLLATE "C"), id);
