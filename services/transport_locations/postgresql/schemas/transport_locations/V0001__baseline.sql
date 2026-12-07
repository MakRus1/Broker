-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';

CREATE TYPE airport_source_v1 AS (
	source_id bigint,
	location_id uuid,
	name text,
	country_code text,
	iata_code text,
	icao_code text,
	search_terms text
);

CREATE TYPE railway_station_source_v1 AS (
	source_id text,
	station_id uuid,
	name text,
	country_code text,
	esr_code text,
	uic_code text,
	search_terms text
);

CREATE TYPE railway_station_v1 AS (
	esr_code text,
	name text,
	country_code text
);

CREATE TYPE railway_station_v2 AS (
	id uuid,
	name text,
	country_code text,
	esr_code text,
	uic_code text,
	esr_source text
);

CREATE TYPE sea_port_source_v1 AS (
	locode text,
	location_id uuid,
	name text,
	country_code text,
	search_terms text
);

CREATE TYPE transport_location_v1 AS (
	id uuid,
	kind text,
	name text,
	country_code text,
	code text
);

CREATE TABLE airport_sources (
    source_id bigint NOT NULL,
    location_id uuid NOT NULL,
    name text NOT NULL,
    country_code text NOT NULL,
    iata_code text,
    icao_code text,
    search_terms text NOT NULL
);

CREATE TABLE directory_sync (
    name text NOT NULL,
    lease uuid,
    next_attempt_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone,
    source_hash text,
    record_count integer,
    source_revision text,
    failure_count integer DEFAULT 0 NOT NULL,
    last_attempt_at timestamp with time zone,
    lease_until timestamp with time zone
);

CREATE TABLE directory_transfers (
    name text NOT NULL,
    completed_at timestamp with time zone NOT NULL
);

CREATE TABLE railway_station_sources (
    source_id text NOT NULL,
    station_id uuid NOT NULL,
    name text NOT NULL,
    country_code text NOT NULL,
    esr_code text,
    uic_code text,
    search_terms text NOT NULL
);

CREATE TABLE railway_stations (
    esr_code text,
    name text NOT NULL,
    country_code text NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    id uuid NOT NULL,
    uic_code text,
    esr_source text,
    manual_override boolean DEFAULT true NOT NULL,
    search_terms text DEFAULT ''::text NOT NULL
);

CREATE TABLE route_locations (
    id uuid NOT NULL,
    kind text NOT NULL,
    name text NOT NULL,
    country_code text NOT NULL,
    code text,
    archived boolean DEFAULT false NOT NULL,
    manual_override boolean DEFAULT false NOT NULL,
    search_terms text
);

CREATE TABLE sea_port_sources (
    locode text NOT NULL,
    location_id uuid NOT NULL,
    name text NOT NULL,
    country_code text NOT NULL,
    search_terms text NOT NULL
);

ALTER TABLE ONLY airport_sources
    ADD CONSTRAINT airport_sources_location_id_key UNIQUE (location_id);

ALTER TABLE ONLY airport_sources
    ADD CONSTRAINT airport_sources_pkey PRIMARY KEY (source_id);

ALTER TABLE ONLY directory_sync
    ADD CONSTRAINT airport_sync_pkey PRIMARY KEY (name);

ALTER TABLE ONLY directory_transfers
    ADD CONSTRAINT directory_transfers_pkey PRIMARY KEY (name);

ALTER TABLE ONLY railway_station_sources
    ADD CONSTRAINT railway_station_sources_pkey PRIMARY KEY (source_id);

ALTER TABLE ONLY railway_station_sources
    ADD CONSTRAINT railway_station_sources_station_id_key UNIQUE (station_id);

ALTER TABLE ONLY railway_stations
    ADD CONSTRAINT railway_stations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY route_locations
    ADD CONSTRAINT route_locations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY sea_port_sources
    ADD CONSTRAINT sea_port_sources_location_id_key UNIQUE (location_id);

ALTER TABLE ONLY sea_port_sources
    ADD CONSTRAINT sea_port_sources_pkey PRIMARY KEY (locode);

CREATE INDEX railway_stations_codes_idx ON railway_stations USING btree (esr_code, country_code);

CREATE INDEX railway_stations_registry_name_idx ON railway_stations USING btree (lower((name COLLATE "und-x-icu")) COLLATE "C", id) WHERE (NOT archived);

CREATE INDEX railway_stations_search_v2_idx ON railway_stations USING gin (lower((((((((name || ' '::text) || COALESCE(esr_code, ''::text)) || ' '::text) || COALESCE(uic_code, ''::text)) || ' '::text) || search_terms) COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops) WHERE (NOT archived);

CREATE INDEX railway_stations_uic_idx ON railway_stations USING btree (uic_code, country_code);

CREATE UNIQUE INDEX route_locations_code ON route_locations USING btree (kind, country_code, code) WHERE (code IS NOT NULL);

CREATE INDEX route_locations_registry_name_idx ON route_locations USING btree (kind, lower((name COLLATE "und-x-icu")) COLLATE "C", id) WHERE (NOT archived);

CREATE INDEX route_locations_registry_search_idx ON route_locations USING gin (lower((((((name || ' '::text) || COALESCE(code, ''::text)) || ' '::text) || COALESCE(search_terms, ''::text)) COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops) WHERE (NOT archived);

ALTER TABLE ONLY airport_sources
    ADD CONSTRAINT airport_sources_location_id_fkey FOREIGN KEY (location_id) REFERENCES route_locations(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY railway_station_sources
    ADD CONSTRAINT railway_station_sources_station_id_fkey FOREIGN KEY (station_id) REFERENCES railway_stations(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY sea_port_sources
    ADD CONSTRAINT sea_port_sources_location_id_fkey FOREIGN KEY (location_id) REFERENCES route_locations(id) DEFERRABLE INITIALLY DEFERRED;

--
--

-- Источники справочников: первая синхронизация — сразу после запуска.
INSERT INTO directory_sync (name, next_attempt_at)
VALUES ('ourairports', now()), ('unlocode', now()), ('osm-railway', now());
