-- Номер букинга клиента: необязательный номер, под которым клиент ведёт перевозку у себя.
-- Колонка допускает NULL, поэтому старые реплики продолжают вставлять и обновлять поставки
-- через shipment_data_v1/shipment_v1 и не трогают новое поле. Новые реплики читают
-- и пишут его через v2; типы v1 удаляются отдельной миграцией после окна отката.
ALTER TABLE shipments ADD COLUMN customer_booking_number TEXT;

CREATE TYPE public.shipment_data_v2 AS (
    number TEXT,
    customer_id UUID,
    reference TEXT,
    customer_booking_number TEXT,
    shipment_date DATE,
    recipient_id UUID,
    logist TEXT,
    cargo_description TEXT,
    status TEXT,
    incoterms TEXT,
    carriage_terms TEXT,
    loading TEXT,
    delivery_city TEXT,
    delivery_country TEXT,
    delivery_address TEXT,
    route_segments public.shipment_route_segment_v1[]
);

CREATE TYPE public.shipment_v2 AS (
    id UUID,
    revision BIGINT,
    number TEXT,
    customer_id UUID,
    reference TEXT,
    customer_booking_number TEXT,
    shipment_date DATE,
    recipient_id UUID,
    logist TEXT,
    cargo_description TEXT,
    status TEXT,
    incoterms TEXT,
    carriage_terms TEXT,
    loading TEXT,
    delivery_city TEXT,
    delivery_country TEXT,
    delivery_address TEXT,
    route_segments public.shipment_route_segment_v1[]
);
