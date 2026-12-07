-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE COLLATION registry_number_order (provider = icu, locale = 'und-u-kn');

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';

CREATE TYPE air_waybill_v1 AS (
	number text,
	date date
);

CREATE TYPE transport_location_v1 AS (
	id uuid,
	kind text,
	name text,
	country_code text,
	code text
);

CREATE TYPE air_details_v1 AS (
	carrier_id uuid,
	origin_airport transport_location_v1,
	destination_airport transport_location_v1,
	eta date,
	etd date,
	departure_date date,
	arrival_date date,
	flight_number text,
	documents air_waybill_v1[]
);

CREATE TYPE bill_of_lading_v1 AS (
	number text,
	date date,
	leg text
);

CREATE TYPE container_fact_v1 AS (
	container_type text,
	ownership text,
	quantity bigint
);

CREATE TYPE idempotent_result_v1 AS (
	request jsonb,
	result jsonb
);

CREATE TYPE shipment_business_rules_v1 AS (
	number_template text,
	reset_number_yearly boolean,
	statuses text[],
	route_types text[],
	planned_containers boolean
);

CREATE TYPE organization_shipment_rules_v1 AS (
	rules shipment_business_rules_v1,
	revision bigint
);

CREATE TYPE route_booking_v1 AS (
	number text,
	status text,
	placed_date date,
	confirmed_date date
);

CREATE TYPE route_document_event_v1 AS (
	date date
);

CREATE TYPE route_plan_v1 AS (
	origin_name text,
	origin_country text,
	origin_address text,
	destination_name text,
	destination_country text,
	destination_address text,
	departure_date date,
	arrival_date date
);

CREATE TYPE sea_details_v1 AS (
	pol transport_location_v1,
	pod transport_location_v1,
	eta date,
	departure_terminal_id uuid,
	arrival_terminal_id uuid,
	departure_date date,
	vessel text,
	voyage text,
	booking route_booking_v1,
	documents bill_of_lading_v1[],
	original_received route_document_event_v1,
	telex_release route_document_event_v1
);

CREATE TYPE shipment_route_segment_v1 AS (
	id uuid,
	type text,
	sea sea_details_v1,
	air air_details_v1,
	plan route_plan_v1
);

CREATE TYPE shipment_data_v1 AS (
	number text,
	customer_id uuid,
	reference text,
	shipment_date date,
	recipient_id uuid,
	logist text,
	cargo_description text,
	status text,
	incoterms text,
	carriage_terms text,
	loading text,
	delivery_city text,
	delivery_country text,
	delivery_address text,
	route_segments shipment_route_segment_v1[]
);

CREATE TYPE shipment_dictionary_value_v1 AS (
	dictionary text,
	code text,
	name text
);

CREATE TYPE shipment_item_v1 AS (
	id uuid,
	revision bigint,
	shipment_id uuid,
	container_type text,
	ownership text,
	planned bigint
);

CREATE TYPE shipment_v1 AS (
	id uuid,
	revision bigint,
	number text,
	customer_id uuid,
	reference text,
	shipment_date date,
	recipient_id uuid,
	logist text,
	cargo_description text,
	status text,
	incoterms text,
	carriage_terms text,
	loading text,
	delivery_city text,
	delivery_country text,
	delivery_address text,
	route_segments shipment_route_segment_v1[]
);

CREATE TYPE transportation_route_segment_v1 AS (
	segment shipment_route_segment_v1,
	execution jsonb
);

CREATE TYPE transportation_v1 AS (
	id uuid,
	revision bigint,
	shipment_id uuid,
	item_id uuid,
	container_type_code text,
	container_ownership text,
	container_number text,
	type text,
	hazardous boolean,
	container_iso_code text,
	incoterms text,
	carriage_terms text,
	loading text,
	route_segments transportation_route_segment_v1[]
);

CREATE TABLE change_log (
    id bigint NOT NULL,
    organization_id uuid NOT NULL,
    entity text NOT NULL,
    entity_id uuid NOT NULL,
    revision bigint NOT NULL,
    action text NOT NULL,
    actor text NOT NULL,
    actor_name text NOT NULL,
    request jsonb NOT NULL,
    snapshot jsonb NOT NULL,
    related_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE change_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME change_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE customer_cargo_suggestions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    value text NOT NULL,
    search_value text NOT NULL,
    removed boolean DEFAULT false NOT NULL,
    used_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    removed_at timestamp with time zone,
    CONSTRAINT customer_cargo_suggestions_value_check CHECK (((length(value) >= 1) AND (length(value) <= 2000)))
);

CREATE TABLE idempotent_results (
    organization_id uuid NOT NULL,
    action text NOT NULL,
    key text NOT NULL,
    request jsonb NOT NULL,
    result jsonb
);

CREATE TABLE organization_shipment_rules (
    organization_id uuid NOT NULL,
    number_template text NOT NULL,
    reset_number_yearly boolean NOT NULL,
    statuses text[] NOT NULL,
    route_types text[] NOT NULL,
    planned_containers boolean NOT NULL,
    revision bigint DEFAULT 1 NOT NULL
);

CREATE TABLE outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    topic text NOT NULL,
    message_key text NOT NULL,
    payload jsonb NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    lease_token uuid
);

CREATE TABLE route_segment_executions (
    organization_id uuid NOT NULL,
    shipment_id uuid NOT NULL,
    transportation_id uuid NOT NULL,
    segment_id uuid NOT NULL,
    type text NOT NULL,
    data jsonb NOT NULL,
    CONSTRAINT route_segment_executions_check CHECK (((NOT (data ? 'rail'::text)) OR (type = ANY (ARRAY['rail'::text, 'international_rail'::text])))),
    CONSTRAINT route_segment_executions_check1 CHECK (((NOT (data ? 'international_road'::text)) OR (type = 'international_road'::text))),
    CONSTRAINT route_segment_executions_check2 CHECK (((NOT (data ? 'pickup'::text)) OR (type = ANY (ARRAY['road'::text, 'pickup'::text])))),
    CONSTRAINT route_segment_executions_check3 CHECK (((NOT (data ? 'sea_unloading_date'::text)) OR (type = 'sea'::text))),
    CONSTRAINT route_segment_executions_data_check CHECK (((jsonb_typeof(data) = 'object'::text) AND (data <> '{}'::jsonb)))
);

CREATE TABLE route_segments (
    organization_id uuid NOT NULL,
    shipment_id uuid NOT NULL,
    id uuid NOT NULL,
    "position" integer NOT NULL,
    type text NOT NULL,
    plan route_plan_v1,
    sea sea_details_v1,
    air air_details_v1,
    CONSTRAINT route_segments_check CHECK (((sea IS NULL) OR (type = 'sea'::text))),
    CONSTRAINT route_segments_check1 CHECK (((air IS NULL) OR (type = 'air'::text))),
    CONSTRAINT route_segments_position_check CHECK (("position" >= 0))
);

CREATE TABLE shipment_dictionary_values (
    dictionary text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    "position" integer NOT NULL,
    active boolean DEFAULT true NOT NULL
);

CREATE TABLE shipment_items (
    organization_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_id uuid NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    container_type_code text NOT NULL,
    container_ownership text NOT NULL,
    planned_quantity integer NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    CONSTRAINT shipment_items_container_ownership_check CHECK ((container_ownership = ANY (ARRAY['SOC'::text, 'COC'::text]))),
    CONSTRAINT shipment_items_container_type_code_check CHECK ((container_type_code ~ '^[A-Z0-9]{2,16}$'::text)),
    CONSTRAINT shipment_items_planned_quantity_check CHECK ((planned_quantity >= 0)),
    CONSTRAINT shipment_items_revision_check CHECK ((revision > 0))
);

CREATE TABLE shipment_number_counters (
    organization_id uuid NOT NULL,
    period integer NOT NULL,
    value bigint NOT NULL,
    CONSTRAINT shipment_number_counters_value_check CHECK ((value > 0))
);

CREATE TABLE shipment_sources (
    organization_id uuid NOT NULL,
    producer text NOT NULL,
    source_type text NOT NULL,
    source_id uuid,
    manual_idempotency_key text,
    shipment_id uuid,
    payload jsonb NOT NULL,
    CONSTRAINT shipment_sources_exactly_one_key CHECK ((num_nonnulls(source_id, manual_idempotency_key) = 1))
);

CREATE TABLE shipments (
    organization_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    plan_revision bigint DEFAULT 1 NOT NULL,
    number text NOT NULL,
    customer_id uuid NOT NULL,
    reference text DEFAULT ''::text NOT NULL,
    shipment_date date DEFAULT CURRENT_DATE NOT NULL,
    recipient_id uuid,
    logist text,
    cargo_description text,
    status text DEFAULT 'Новая'::text NOT NULL,
    incoterms text,
    carriage_terms text,
    loading text,
    delivery_city text,
    delivery_country text,
    delivery_address text,
    CONSTRAINT shipments_plan_revision_check CHECK ((plan_revision > 0)),
    CONSTRAINT shipments_revision_check CHECK ((revision > 0))
);

CREATE TABLE transportations (
    organization_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    number bigint NOT NULL,
    shipment_id uuid NOT NULL,
    item_id uuid,
    revision bigint DEFAULT 1 NOT NULL,
    type text DEFAULT 'container'::text NOT NULL,
    hazardous boolean DEFAULT false NOT NULL,
    container_type_code text,
    container_ownership text,
    container_number text,
    container_iso_code text,
    CONSTRAINT transportations_check CHECK (((container_iso_code IS NULL) OR ((type = 'container'::text) AND (container_type_code IS NOT NULL) AND (container_iso_code ~ '^[A-Z0-9]{4}$'::text)))),
    CONSTRAINT transportations_container_ownership_check CHECK ((container_ownership = ANY (ARRAY['SOC'::text, 'COC'::text]))),
    CONSTRAINT transportations_revision_check CHECK ((revision > 0))
);

ALTER TABLE transportations ALTER COLUMN number ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME transportations_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- Функции читают таблицы маршрута, поэтому идут после таблиц.
CREATE FUNCTION shipment_route(organization uuid, shipment uuid) RETURNS shipment_route_segment_v1[]
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT COALESCE(array_agg(ROW(segment.id, segment.type, segment.sea, segment.air, segment.plan)
        ::shipment_route_segment_v1 ORDER BY segment.position), '{}')
    FROM route_segments AS segment
    WHERE segment.organization_id = organization AND segment.shipment_id = shipment;
$$;

CREATE FUNCTION transportation_route(organization uuid, shipment uuid, transportation uuid) RETURNS transportation_route_segment_v1[]
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT COALESCE(array_agg(ROW(
        ROW(segment.id, segment.type, segment.sea, segment.air, segment.plan)::shipment_route_segment_v1,
        execution.data)::transportation_route_segment_v1 ORDER BY segment.position), '{}')
    FROM route_segments AS segment
    LEFT JOIN route_segment_executions AS execution
        ON execution.organization_id = segment.organization_id
       AND execution.transportation_id = transportation
       AND execution.segment_id = segment.id
    WHERE segment.organization_id = organization AND segment.shipment_id = shipment;
$$;

ALTER TABLE ONLY change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY customer_cargo_suggestions
    ADD CONSTRAINT customer_cargo_suggestions_organization_id_customer_id_valu_key UNIQUE (organization_id, customer_id, value);

ALTER TABLE ONLY customer_cargo_suggestions
    ADD CONSTRAINT customer_cargo_suggestions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY idempotent_results
    ADD CONSTRAINT idempotent_results_pkey PRIMARY KEY (organization_id, action, key);

ALTER TABLE ONLY organization_shipment_rules
    ADD CONSTRAINT organization_shipment_rules_pkey PRIMARY KEY (organization_id);

ALTER TABLE ONLY outbox
    ADD CONSTRAINT outbox_pkey PRIMARY KEY (id);

ALTER TABLE ONLY outbox
    ADD CONSTRAINT outbox_topic_message_key_key UNIQUE (topic, message_key);

ALTER TABLE ONLY route_segment_executions
    ADD CONSTRAINT route_segment_executions_pkey PRIMARY KEY (organization_id, transportation_id, segment_id);

ALTER TABLE ONLY route_segments
    ADD CONSTRAINT route_segments_organization_id_shipment_id_id_type_key UNIQUE (organization_id, shipment_id, id, type);

ALTER TABLE ONLY route_segments
    ADD CONSTRAINT route_segments_pkey PRIMARY KEY (organization_id, shipment_id, id);

ALTER TABLE ONLY route_segments
    ADD CONSTRAINT route_segments_position_key UNIQUE (organization_id, shipment_id, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY shipment_dictionary_values
    ADD CONSTRAINT shipment_dictionary_values_pkey PRIMARY KEY (dictionary, code);

ALTER TABLE ONLY shipment_items
    ADD CONSTRAINT shipment_items_organization_id_shipment_id_id_key UNIQUE (organization_id, shipment_id, id);

ALTER TABLE ONLY shipment_items
    ADD CONSTRAINT shipment_items_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY shipment_number_counters
    ADD CONSTRAINT shipment_number_counters_pkey PRIMARY KEY (organization_id, period);

ALTER TABLE ONLY shipment_sources
    ADD CONSTRAINT shipment_sources_organization_id_shipment_id_key UNIQUE (organization_id, shipment_id);

ALTER TABLE ONLY shipments
    ADD CONSTRAINT shipments_organization_id_number_key UNIQUE (organization_id, number);

ALTER TABLE ONLY shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY transportations
    ADD CONSTRAINT transportations_number_key UNIQUE (number);

ALTER TABLE ONLY transportations
    ADD CONSTRAINT transportations_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY transportations
    ADD CONSTRAINT transportations_shipment_key UNIQUE (organization_id, shipment_id, id);

CREATE INDEX change_log_entity_idx ON change_log USING btree (organization_id, entity, entity_id, id);

CREATE INDEX change_log_related_idx ON change_log USING gin (related_ids);

CREATE INDEX customer_cargo_suggestions_active_expiration ON customer_cargo_suggestions USING btree (used_at) WHERE (NOT removed);

CREATE INDEX customer_cargo_suggestions_removed_expiration ON customer_cargo_suggestions USING btree (removed_at) WHERE removed;

CREATE INDEX outbox_due_idx ON outbox USING btree (topic, available_at, id);

CREATE INDEX route_segment_executions_destination_station_idx ON route_segment_executions USING btree (organization_id, (((data #>> '{rail,destination_station,id}'::text[]))::uuid));

CREATE INDEX route_segment_executions_origin_station_idx ON route_segment_executions USING btree (organization_id, (((data #>> '{rail,origin_station,id}'::text[]))::uuid));

CREATE INDEX route_segment_executions_segment_idx ON route_segment_executions USING btree (organization_id, shipment_id, segment_id, type);

CREATE UNIQUE INDEX shipment_items_active_container_idx ON shipment_items USING btree (organization_id, shipment_id, container_type_code, container_ownership) WHERE (NOT archived);

CREATE UNIQUE INDEX shipment_sources_manual_key_unique ON shipment_sources USING btree (organization_id, producer, source_type, manual_idempotency_key) WHERE (manual_idempotency_key IS NOT NULL);

CREATE UNIQUE INDEX shipment_sources_source_id_unique ON shipment_sources USING btree (organization_id, producer, source_type, source_id) WHERE (source_id IS NOT NULL);

CREATE INDEX shipments_registry_date_idx ON shipments USING btree (organization_id, shipment_date, id);

CREATE INDEX shipments_registry_number_idx ON shipments USING btree (organization_id, lower((number COLLATE "und-x-icu")) COLLATE registry_number_order, id);

CREATE INDEX shipments_registry_search_idx ON shipments USING gin (lower((number COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops, lower((COALESCE(cargo_description, ''::text) COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops);

CREATE INDEX transportations_container_plan_idx ON transportations USING btree (organization_id, shipment_id, container_type_code, container_ownership) INCLUDE (type);

CREATE INDEX transportations_item_idx ON transportations USING btree (organization_id, item_id, id);

CREATE INDEX transportations_registry_number_idx ON transportations USING btree (organization_id, lower((COALESCE(container_number, ''::text) COLLATE "und-x-icu")) COLLATE registry_number_order, id);

CREATE INDEX transportations_registry_search_idx ON transportations USING gin (lower((COALESCE(container_number, ''::text) COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops);

ALTER TABLE ONLY route_segment_executions
    ADD CONSTRAINT route_segment_executions_segment_fkey FOREIGN KEY (organization_id, shipment_id, segment_id, type) REFERENCES route_segments(organization_id, shipment_id, id, type) ON DELETE RESTRICT;

ALTER TABLE ONLY route_segment_executions
    ADD CONSTRAINT route_segment_executions_transportation_fkey FOREIGN KEY (organization_id, shipment_id, transportation_id) REFERENCES transportations(organization_id, shipment_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY route_segments
    ADD CONSTRAINT route_segments_organization_id_shipment_id_fkey FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments(organization_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY shipment_items
    ADD CONSTRAINT shipment_items_organization_id_shipment_id_fkey FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments(organization_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY shipment_sources
    ADD CONSTRAINT shipment_sources_organization_id_shipment_id_fkey FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments(organization_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY transportations
    ADD CONSTRAINT transportations_organization_id_shipment_id_fkey FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments(organization_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY transportations
    ADD CONSTRAINT transportations_organization_id_shipment_id_item_id_fkey FOREIGN KEY (organization_id, shipment_id, item_id) REFERENCES shipment_items(organization_id, shipment_id, id) ON DELETE RESTRICT;

--
--

-- Справочники поставки.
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
