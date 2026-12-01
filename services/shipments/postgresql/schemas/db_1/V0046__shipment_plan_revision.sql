-- Отдельная редакция плана контейнеров. Изменение плана больше не повышает редакцию
-- поставки: правка полей поставки и добавление позиции не мешают друг другу.
ALTER TABLE shipments
    ADD COLUMN plan_revision BIGINT NOT NULL DEFAULT 1 CHECK (plan_revision > 0);
