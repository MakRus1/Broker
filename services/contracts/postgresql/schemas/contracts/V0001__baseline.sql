-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE COLLATION registry_number_order (provider = icu, locale = 'und-u-kn');

CREATE TYPE contract_v1 AS (
	id uuid,
	own_company_id uuid,
	counterparty_id uuid,
	number text,
	contract_date date,
	valid_until date,
	currency text,
	own_bank_account_id uuid,
	counterparty_bank_account_id uuid,
	payment_delay_days integer,
	note text,
	archived boolean,
	revision bigint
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

CREATE TABLE contract_numbering (
    organization_id uuid NOT NULL,
    number_template text NOT NULL,
    reset_number_yearly boolean NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE contracts (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    own_company_id uuid NOT NULL,
    counterparty_id uuid NOT NULL,
    number text NOT NULL,
    contract_date date NOT NULL,
    valid_until date,
    currency text NOT NULL,
    own_bank_account_id uuid,
    counterparty_bank_account_id uuid,
    payment_delay_days integer,
    note text,
    archived boolean NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE document_number_counters (
    organization_id uuid NOT NULL,
    kind text NOT NULL,
    period integer NOT NULL,
    value bigint NOT NULL
);

ALTER TABLE ONLY change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY contract_numbering
    ADD CONSTRAINT contract_numbering_pkey PRIMARY KEY (organization_id);

ALTER TABLE ONLY contracts
    ADD CONSTRAINT contracts_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY document_number_counters
    ADD CONSTRAINT document_number_counters_pkey PRIMARY KEY (organization_id, kind, period);

CREATE INDEX change_log_entity_idx ON change_log USING btree (organization_id, entity, entity_id, id);

CREATE INDEX change_log_related_idx ON change_log USING gin (related_ids);

CREATE INDEX contracts_counterparty_idx ON contracts USING btree (organization_id, counterparty_id);

CREATE INDEX contracts_date_idx ON contracts USING btree (organization_id, contract_date, id);

CREATE INDEX contracts_number_idx ON contracts USING btree (organization_id, lower((number COLLATE "und-x-icu")) COLLATE registry_number_order, id);

CREATE INDEX contracts_own_company_idx ON contracts USING btree (organization_id, own_company_id);

CREATE INDEX contracts_valid_until_idx ON contracts USING btree (organization_id, COALESCE(valid_until, '9999-12-31'::date), id);

--
--
