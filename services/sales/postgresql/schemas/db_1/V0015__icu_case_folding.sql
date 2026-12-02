-- Поиск в реестрах без учёта регистра не зависит от локали базы: lower() под ICU
-- сворачивает кириллицу и в базе с локалью C. Индексы повторяют новые выражения поиска.
DROP INDEX sales_inquiries_number_idx;
CREATE INDEX sales_inquiries_number_idx ON sales_inquiries
    (organization_id, (lower(number COLLATE "und-x-icu") COLLATE public.registry_number_order), id);
