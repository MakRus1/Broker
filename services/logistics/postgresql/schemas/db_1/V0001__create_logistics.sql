-- Базовая схема Logistics: поставки, плановые позиции, маршрут поставки и перевозки.
-- Ссылки на другие сервисы (клиенты, контрагенты, локации, сотрудники) хранятся
-- только идентификаторами. Внутри базы ключи составные с organization_id.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- Номера сортируются естественно: «2» раньше «10».
CREATE COLLATION public.registry_number_order (provider = icu, locale = 'und-u-kn');

-- Маршрут поставки хранится массивом участков в строке поставки.
CREATE TYPE public.transport_location_v1 AS (
    id UUID,
    kind TEXT,
    name TEXT,
    country_code TEXT,
    code TEXT
);

CREATE TYPE public.route_plan_v1 AS (
    origin_name TEXT,
    origin_country TEXT,
    origin_address TEXT,
    destination_name TEXT,
    destination_country TEXT,
    destination_address TEXT,
    departure_date DATE,
    arrival_date DATE
);

CREATE TYPE public.route_booking_v1 AS (
    number TEXT,
    status TEXT,
    placed_date DATE,
    confirmed_date DATE
);

CREATE TYPE public.bill_of_lading_v1 AS (
    number TEXT,
    date DATE,
    leg TEXT
);

CREATE TYPE public.route_document_event_v1 AS (
    date DATE
);

CREATE TYPE public.sea_details_v1 AS (
    pol public.transport_location_v1,
    pod public.transport_location_v1,
    eta DATE,
    departure_terminal_id UUID,
    arrival_terminal_id UUID,
    departure_date DATE,
    vessel TEXT,
    voyage TEXT,
    booking public.route_booking_v1,
    documents public.bill_of_lading_v1[],
    original_received public.route_document_event_v1,
    telex_release public.route_document_event_v1
);

CREATE TYPE public.air_waybill_v1 AS (
    number TEXT,
    date DATE
);

CREATE TYPE public.air_details_v1 AS (
    carrier_id UUID,
    origin_airport public.transport_location_v1,
    destination_airport public.transport_location_v1,
    eta DATE,
    etd DATE,
    departure_date DATE,
    arrival_date DATE,
    flight_number TEXT,
    documents public.air_waybill_v1[]
);

CREATE TYPE public.shipment_route_segment_v1 AS (
    id UUID,
    type TEXT,
    sea public.sea_details_v1,
    air public.air_details_v1,
    plan public.route_plan_v1
);

CREATE TYPE public.shipment_data_v1 AS (
    number TEXT,
    customer_id UUID,
    reference TEXT,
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

CREATE TYPE public.shipment_v1 AS (
    id UUID,
    revision BIGINT,
    number TEXT,
    customer_id UUID,
    reference TEXT,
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

CREATE TYPE public.shipment_item_v1 AS (
    id UUID,
    revision BIGINT,
    shipment_id UUID,
    container_type TEXT,
    ownership TEXT,
    planned BIGINT
);

CREATE TYPE public.transportation_v1 AS (
    id UUID,
    revision BIGINT,
    shipment_id UUID,
    item_id UUID,
    container_type TEXT,
    ownership TEXT,
    container_number TEXT,
    type TEXT,
    hazardous BOOLEAN,
    route_segments JSONB,
    container_iso_code TEXT
);

-- Созданные перевозки по типу и принадлежности контейнера для плана поставки.
CREATE TYPE public.container_fact_v1 AS (
    container_type TEXT,
    ownership TEXT,
    quantity BIGINT
);

CREATE TYPE public.shipment_business_rules_v1 AS (
    number_template TEXT,
    reset_number_yearly BOOLEAN,
    statuses TEXT[],
    route_types TEXT[],
    planned_containers BOOLEAN
);

CREATE TYPE public.organization_shipment_rules_v1 AS (
    rules public.shipment_business_rules_v1,
    revision BIGINT
);

CREATE TYPE public.shipment_dictionary_value_v1 AS (
    dictionary TEXT,
    code TEXT,
    name TEXT
);

CREATE TYPE public.idempotent_result_v1 AS (
    request JSONB,
    result JSONB
);

CREATE TABLE shipments (
    organization_id UUID NOT NULL,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    -- Редакция плана контейнеров: меняется при добавлении и правке позиций.
    plan_revision BIGINT NOT NULL DEFAULT 1 CHECK (plan_revision > 0),
    number TEXT NOT NULL,
    customer_id UUID NOT NULL,
    reference TEXT NOT NULL DEFAULT '',
    shipment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    recipient_id UUID,
    logist TEXT,
    cargo_description TEXT,
    status TEXT NOT NULL DEFAULT 'Новая',
    incoterms TEXT,
    carriage_terms TEXT,
    loading TEXT,
    delivery_city TEXT,
    delivery_country TEXT,
    delivery_address TEXT,
    route_segments public.shipment_route_segment_v1[] NOT NULL,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, number)
);

CREATE INDEX shipments_registry_date_idx ON shipments (organization_id, shipment_date, id);
CREATE INDEX shipments_registry_number_idx
    ON shipments (organization_id, lower(number COLLATE "und-x-icu") COLLATE public.registry_number_order, id);
CREATE INDEX shipments_registry_search_idx ON shipments USING gin (
    lower(number COLLATE "und-x-icu") COLLATE "C" gin_trgm_ops,
    lower(COALESCE(cargo_description, '') COLLATE "und-x-icu") COLLATE "C" gin_trgm_ops);

-- Источник поставки: ручной ключ идемпотентности или команда доверенного сервиса.
CREATE TABLE shipment_sources (
    organization_id UUID NOT NULL,
    producer TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_id UUID,
    manual_idempotency_key TEXT,
    shipment_id UUID,
    payload JSONB NOT NULL,
    CONSTRAINT shipment_sources_exactly_one_key CHECK (num_nonnulls(source_id, manual_idempotency_key) = 1),
    UNIQUE (organization_id, shipment_id),
    FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments (organization_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX shipment_sources_source_id_unique
    ON shipment_sources (organization_id, producer, source_type, source_id) WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX shipment_sources_manual_key_unique
    ON shipment_sources (organization_id, producer, source_type, manual_idempotency_key)
    WHERE manual_idempotency_key IS NOT NULL;

CREATE TABLE shipment_number_counters (
    organization_id UUID NOT NULL,
    period INTEGER NOT NULL,
    value BIGINT NOT NULL CHECK (value > 0),
    PRIMARY KEY (organization_id, period)
);

-- Плановые позиции контейнеров поставки.
CREATE TABLE shipment_items (
    organization_id UUID NOT NULL,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    shipment_id UUID NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    container_type_code TEXT NOT NULL CHECK (container_type_code ~ '^[A-Z0-9]{2,16}$'),
    container_ownership TEXT NOT NULL CHECK (container_ownership IN ('SOC', 'COC')),
    planned_quantity INTEGER NOT NULL CHECK (planned_quantity >= 0),
    archived BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (organization_id, id),
    -- Цель ключа перевозки: позиция обязана принадлежать той же поставке.
    UNIQUE (organization_id, shipment_id, id),
    FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments (organization_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX shipment_items_active_container_idx
    ON shipment_items (organization_id, shipment_id, container_type_code, container_ownership) WHERE NOT archived;

-- Перевозка: участки маршрута поставки и собственные данные перевозки по ним (route_segments).
CREATE TABLE transportations (
    organization_id UUID NOT NULL,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    number BIGINT GENERATED ALWAYS AS IDENTITY,
    shipment_id UUID NOT NULL,
    item_id UUID,
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    type TEXT NOT NULL DEFAULT 'container',
    hazardous BOOLEAN NOT NULL DEFAULT FALSE,
    container_type_code TEXT,
    container_ownership TEXT CHECK (container_ownership IN ('SOC', 'COC')),
    container_number TEXT,
    container_iso_code TEXT,
    route_segments JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(route_segments) = 'array'),
    PRIMARY KEY (organization_id, id),
    UNIQUE (number),
    CHECK (container_iso_code IS NULL OR (type = 'container' AND container_type_code IS NOT NULL
        AND container_iso_code ~ '^[A-Z0-9]{4}$')),
    FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments (organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, shipment_id, item_id)
        REFERENCES shipment_items (organization_id, shipment_id, id) ON DELETE RESTRICT
);

CREATE INDEX transportations_shipment_idx ON transportations (organization_id, shipment_id, id);
CREATE INDEX transportations_item_idx ON transportations (organization_id, item_id, id);
CREATE INDEX transportations_container_plan_idx
    ON transportations (organization_id, shipment_id, container_type_code, container_ownership) INCLUDE (type);
CREATE INDEX transportations_registry_number_idx ON transportations (organization_id,
    lower(COALESCE(container_number, '') COLLATE "und-x-icu") COLLATE public.registry_number_order, id);
CREATE INDEX transportations_registry_search_idx
    ON transportations USING gin (lower(COALESCE(container_number, '') COLLATE "und-x-icu") COLLATE "C" gin_trgm_ops);

-- Станции ЖД-участков перевозки для отбора кандидатов в реестре.
CREATE FUNCTION public.transportation_route_station_ids(route JSONB, point TEXT) RETURNS UUID[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT COALESCE(array_agg((segment #>> ARRAY['rail', point, 'id'])::UUID)
        FILTER (WHERE segment #>> ARRAY['rail', point, 'id'] IS NOT NULL), ARRAY[]::UUID[])
    FROM jsonb_array_elements(route) AS segment;
$$;

CREATE INDEX transportations_origin_station_ids_idx
    ON transportations USING gin (public.transportation_route_station_ids(route_segments, 'origin_station'));
CREATE INDEX transportations_destination_station_ids_idx
    ON transportations USING gin (public.transportation_route_station_ids(route_segments, 'destination_station'));

-- Подсказки описания груза по клиенту.
CREATE TABLE customer_cargo_suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    customer_id UUID NOT NULL,
    value TEXT NOT NULL CHECK (length(value) BETWEEN 1 AND 2000),
    search_value TEXT NOT NULL,
    removed BOOLEAN NOT NULL DEFAULT FALSE,
    used_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    removed_at TIMESTAMPTZ,
    UNIQUE (organization_id, customer_id, value)
);

CREATE INDEX customer_cargo_suggestions_active_expiration ON customer_cargo_suggestions (used_at) WHERE NOT removed;
CREATE INDEX customer_cargo_suggestions_removed_expiration ON customer_cargo_suggestions (removed_at) WHERE removed;

-- Результаты идемпотентных команд: действие журнала и ключ клиента.
CREATE TABLE idempotent_results (
    organization_id UUID NOT NULL,
    action TEXT NOT NULL,
    key TEXT NOT NULL,
    request JSONB NOT NULL,
    result JSONB,
    PRIMARY KEY (organization_id, action, key)
);

-- Правила поставок организации (админка).
CREATE TABLE organization_shipment_rules (
    organization_id UUID PRIMARY KEY,
    number_template TEXT NOT NULL,
    reset_number_yearly BOOLEAN NOT NULL,
    statuses TEXT[] NOT NULL,
    route_types TEXT[] NOT NULL,
    planned_containers BOOLEAN NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1
);

-- Справочники карточки поставки.
CREATE TABLE shipment_dictionary_values (
    dictionary TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    position INTEGER NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (dictionary, code)
);

INSERT INTO shipment_dictionary_values (dictionary, code, name, position)
VALUES
    ('incoterms', 'EXW', 'EXW', 0),
    ('incoterms', 'FCA', 'FCA', 1),
    ('incoterms', 'CPT', 'CPT', 2),
    ('incoterms', 'CIP', 'CIP', 3),
    ('incoterms', 'DAP', 'DAP', 4),
    ('incoterms', 'DPU', 'DPU', 5),
    ('incoterms', 'DDP', 'DDP', 6),
    ('incoterms', 'FAS', 'FAS', 7),
    ('incoterms', 'FOB', 'FOB', 8),
    ('incoterms', 'CFR', 'CFR', 9),
    ('incoterms', 'CIF', 'CIF', 10),
    ('carriage_terms', 'FIFO', 'FIFO', 0),
    ('carriage_terms', 'FILO', 'FILO', 1),
    ('carriage_terms', 'LIFO', 'LIFO', 2),
    ('carriage_terms', 'LILO', 'LILO', 3),
    ('loading', 'FTL', 'FTL', 0),
    ('loading', 'LTL', 'LTL', 1),
    ('loading', 'FCL', 'FCL', 2),
    ('loading', 'LCL', 'LCL', 3),
    ('route_type', 'sea', 'Море', 0),
    ('route_type', 'international_rail', 'Международное ЖД', 1),
    ('route_type', 'international_road', 'Международное авто', 2),
    ('route_type', 'rail', 'ЖД РФ', 3),
    ('route_type', 'road', 'Авто', 4),
    ('route_type', 'pickup', 'Вывоз', 5),
    ('route_type', 'air', 'Авиа', 6);
