-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';

CREATE TYPE bank_account_v1 AS (
	id uuid,
	counterparty_id uuid,
	name text,
	number text,
	currency text,
	bank_name text,
	bic text,
	swift text,
	correspondent_account text,
	iban text,
	is_primary boolean,
	archived boolean,
	revision bigint
);

CREATE TYPE counterparty_v1 AS (
	id uuid,
	name text
);

CREATE TYPE counterparty_v2 AS (
	id uuid,
	name text,
	revision bigint,
	archived boolean,
	legal_name text,
	country_code text,
	tax_id text,
	registration_id text,
	legal_address text,
	roles text[],
	contacts jsonb
);

CREATE TYPE counterparty_v3 AS (
	id uuid,
	name text,
	revision bigint,
	archived boolean,
	legal_name text,
	country_code text,
	tax_id text,
	registration_id text,
	legal_address text,
	roles text[],
	contacts jsonb
);

CREATE TYPE counterparty_v4 AS (
	id uuid,
	name text,
	revision bigint,
	archived boolean,
	legal_name text,
	country_code text,
	tax_id text,
	registration_id text,
	legal_address text,
	roles text[],
	contacts jsonb,
	kpp text
);

CREATE TYPE counterparty_v5 AS (
	id uuid,
	name text,
	revision bigint,
	archived boolean,
	legal_name text,
	country_code text,
	tax_id text,
	registration_id text,
	legal_address text,
	roles text[],
	contacts jsonb,
	kpp text,
	logist text
);

CREATE TYPE counterparty_v6 AS (
	id uuid,
	name text,
	revision bigint,
	archived boolean,
	legal_name text,
	country_code text,
	tax_id text,
	registration_id text,
	legal_address text,
	roles text[],
	contacts jsonb,
	kpp text,
	logist text,
	own_company boolean
);

CREATE TABLE bank_accounts (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    counterparty_id uuid NOT NULL,
    name text NOT NULL,
    number text NOT NULL,
    currency text NOT NULL,
    bank_name text NOT NULL,
    bic text,
    swift text,
    correspondent_account text,
    iban text,
    is_primary boolean NOT NULL,
    archived boolean NOT NULL,
    revision bigint NOT NULL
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
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    related_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL
);

ALTER TABLE change_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME change_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE counterparties (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    name text NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    legal_name text,
    country_code text,
    tax_id text,
    registration_id text,
    legal_address text,
    roles text[] DEFAULT '{}'::text[] NOT NULL,
    contacts jsonb DEFAULT '[]'::jsonb NOT NULL,
    kpp text,
    logist text,
    own_company boolean DEFAULT false NOT NULL,
    CONSTRAINT counterparties_contacts_check CHECK ((jsonb_typeof(contacts) = 'array'::text)),
    CONSTRAINT counterparties_country_code_check CHECK ((country_code ~ '^(|[A-Z]{2})$'::text)),
    CONSTRAINT counterparties_kpp_format CHECK (((kpp IS NULL) OR (kpp ~ '^[0-9]{9}$'::text))),
    CONSTRAINT counterparties_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 256))),
    CONSTRAINT counterparties_revision_check CHECK ((revision > 0))
);

ALTER TABLE ONLY bank_accounts
    ADD CONSTRAINT bank_accounts_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY counterparties
    ADD CONSTRAINT counterparties_pkey PRIMARY KEY (organization_id, id);

CREATE UNIQUE INDEX bank_accounts_number_idx ON bank_accounts USING btree (organization_id, counterparty_id, currency, number) WHERE (NOT archived);

CREATE INDEX bank_accounts_owner_idx ON bank_accounts USING btree (organization_id, counterparty_id);

CREATE UNIQUE INDEX bank_accounts_primary_idx ON bank_accounts USING btree (organization_id, counterparty_id, currency) WHERE (is_primary AND (NOT archived));

CREATE INDEX change_log_entity_idx ON change_log USING btree (organization_id, entity, entity_id, id);

CREATE INDEX change_log_related_idx ON change_log USING gin (related_ids);

CREATE INDEX counterparties_registry_name_idx ON counterparties USING btree (organization_id, lower((name COLLATE "und-x-icu")) COLLATE "C", id);

CREATE INDEX counterparties_registry_search_idx ON counterparties USING gin (lower((((((name || ' '::text) || COALESCE(legal_name, ''::text)) || ' '::text) || COALESCE(tax_id, ''::text)) COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops);

CREATE UNIQUE INDEX counterparties_requisites_idx ON counterparties USING btree (organization_id, country_code, tax_id) WHERE (tax_id <> ''::text);

ALTER TABLE ONLY bank_accounts
    ADD CONSTRAINT bank_accounts_organization_id_counterparty_id_fkey FOREIGN KEY (organization_id, counterparty_id) REFERENCES counterparties(organization_id, id);

--
--
