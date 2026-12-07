-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE COLLATION registry_number_order (provider = icu, locale = 'und-u-kn');

CREATE TYPE financial_label_v1 AS (
	id uuid,
	name text,
	direction text,
	unit text,
	currency text,
	vat_mode text,
	vat_rate_basis_points integer,
	note text,
	archived boolean,
	revision bigint
);

CREATE TYPE invoice_v1 AS (
	id uuid,
	direction text,
	number text,
	invoice_date date,
	due_date date,
	own_company_id uuid,
	counterparty_id uuid,
	own_bank_account_id uuid,
	counterparty_bank_account_id uuid,
	contract_id uuid,
	currency text,
	note text,
	archived boolean,
	revision bigint,
	net_minor bigint,
	vat_minor bigint,
	total_minor bigint
);

CREATE TYPE payment_v1 AS (
	id uuid,
	kind text,
	number text,
	payment_date date,
	own_company_id uuid,
	counterparty_id uuid,
	own_bank_account_id uuid,
	counterparty_bank_account_id uuid,
	currency text,
	amount_minor bigint,
	purpose text,
	note text,
	archived boolean,
	revision bigint
);

CREATE TYPE service_charge_v1 AS (
	id uuid,
	shipment_id uuid,
	transportation_id uuid,
	label_id uuid,
	direction text,
	unit text,
	counterparty_id uuid,
	contract_id uuid,
	quantity_milli bigint,
	price_minor bigint,
	currency text,
	vat_mode text,
	vat_rate_basis_points integer,
	net_minor bigint,
	vat_minor bigint,
	total_minor bigint,
	note text,
	archived boolean,
	revision bigint,
	price_mode text,
	service_date date,
	invoice_currency text,
	invoice_rate_millionths bigint,
	invoice_rate_date date,
	invoice_rate_source text,
	invoice_net_minor bigint,
	invoice_vat_minor bigint,
	invoice_total_minor bigint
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

CREATE TABLE document_number_counters (
    organization_id uuid NOT NULL,
    kind text NOT NULL,
    period integer NOT NULL,
    value bigint NOT NULL
);

CREATE TABLE exchange_rate_days (
    requested_date date NOT NULL,
    rate_date date NOT NULL
);

CREATE TABLE exchange_rates (
    requested_date date NOT NULL,
    currency text NOT NULL,
    rub_millionths bigint NOT NULL,
    nominal bigint NOT NULL
);

CREATE TABLE finance_settings (
    organization_id uuid NOT NULL,
    reporting_currency text NOT NULL,
    revision bigint NOT NULL,
    outgoing_number_template text NOT NULL,
    incoming_number_template text NOT NULL,
    reset_numbers_yearly boolean NOT NULL
);

CREATE TABLE financial_labels (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    name text NOT NULL,
    direction text NOT NULL,
    unit text NOT NULL,
    currency text NOT NULL,
    vat_mode text NOT NULL,
    vat_rate_basis_points integer,
    note text,
    archived boolean NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE invoice_print_snapshots (
    organization_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    revision bigint NOT NULL,
    snapshot jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE invoice_service_charges (
    organization_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    service_charge_id uuid NOT NULL,
    released boolean NOT NULL,
    snapshot service_charge_v1 NOT NULL
);

CREATE TABLE invoices (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    direction text NOT NULL,
    number text NOT NULL,
    invoice_date date NOT NULL,
    due_date date,
    own_company_id uuid NOT NULL,
    counterparty_id uuid NOT NULL,
    own_bank_account_id uuid,
    counterparty_bank_account_id uuid,
    contract_id uuid,
    currency text NOT NULL,
    note text,
    archived boolean NOT NULL,
    revision bigint NOT NULL,
    net_minor bigint NOT NULL,
    vat_minor bigint NOT NULL,
    total_minor bigint NOT NULL
);

CREATE TABLE payment_allocations (
    organization_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    amount_minor bigint NOT NULL
);

CREATE TABLE payments (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    kind text NOT NULL,
    number text NOT NULL,
    payment_date date NOT NULL,
    own_company_id uuid NOT NULL,
    counterparty_id uuid NOT NULL,
    own_bank_account_id uuid,
    counterparty_bank_account_id uuid,
    currency text NOT NULL,
    amount_minor bigint NOT NULL,
    purpose text,
    note text,
    archived boolean NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE service_charge_imports (
    organization_id uuid NOT NULL,
    producer text NOT NULL,
    id uuid NOT NULL,
    document jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE service_charges (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    shipment_id uuid,
    transportation_id uuid,
    label_id uuid NOT NULL,
    direction text NOT NULL,
    unit text NOT NULL,
    counterparty_id uuid NOT NULL,
    contract_id uuid,
    quantity_milli bigint NOT NULL,
    price_minor bigint NOT NULL,
    currency text NOT NULL,
    vat_mode text NOT NULL,
    vat_rate_basis_points integer,
    net_minor bigint NOT NULL,
    vat_minor bigint NOT NULL,
    total_minor bigint NOT NULL,
    note text,
    archived boolean NOT NULL,
    revision bigint NOT NULL,
    price_mode text NOT NULL,
    service_date date NOT NULL,
    invoice_currency text NOT NULL,
    invoice_rate_millionths bigint NOT NULL,
    invoice_rate_date date NOT NULL,
    invoice_rate_source text NOT NULL,
    invoice_net_minor bigint NOT NULL,
    invoice_vat_minor bigint NOT NULL,
    invoice_total_minor bigint NOT NULL,
    CONSTRAINT transportation_requires_shipment CHECK (((transportation_id IS NULL) OR (shipment_id IS NOT NULL)))
);

ALTER TABLE ONLY change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY document_number_counters
    ADD CONSTRAINT document_number_counters_pkey PRIMARY KEY (organization_id, kind, period);

ALTER TABLE ONLY exchange_rate_days
    ADD CONSTRAINT exchange_rate_days_pkey PRIMARY KEY (requested_date);

ALTER TABLE ONLY exchange_rates
    ADD CONSTRAINT exchange_rates_pkey PRIMARY KEY (requested_date, currency);

ALTER TABLE ONLY finance_settings
    ADD CONSTRAINT finance_settings_pkey PRIMARY KEY (organization_id);

ALTER TABLE ONLY financial_labels
    ADD CONSTRAINT financial_labels_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY invoice_print_snapshots
    ADD CONSTRAINT invoice_print_snapshots_pkey PRIMARY KEY (organization_id, invoice_id, revision);

ALTER TABLE ONLY invoice_service_charges
    ADD CONSTRAINT invoice_service_charges_pkey PRIMARY KEY (organization_id, invoice_id, service_charge_id);

ALTER TABLE ONLY invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY payment_allocations
    ADD CONSTRAINT payment_allocations_pkey PRIMARY KEY (organization_id, payment_id, invoice_id);

ALTER TABLE ONLY payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY service_charge_imports
    ADD CONSTRAINT service_charge_imports_pkey PRIMARY KEY (organization_id, producer, id);

ALTER TABLE ONLY service_charges
    ADD CONSTRAINT service_charges_pkey PRIMARY KEY (organization_id, id);

CREATE INDEX change_log_entity_idx ON change_log USING btree (organization_id, entity, entity_id, id);

CREATE INDEX change_log_related_idx ON change_log USING gin (related_ids);

CREATE INDEX financial_labels_name_idx ON financial_labels USING btree (organization_id, lower((name COLLATE "und-x-icu")) COLLATE "C", id);

CREATE UNIQUE INDEX invoice_service_charges_active ON invoice_service_charges USING btree (organization_id, service_charge_id) WHERE (NOT released);

CREATE INDEX invoices_counterparty_dates ON invoices USING btree (organization_id, counterparty_id, invoice_date, id) WHERE (NOT archived);

CREATE INDEX invoices_counterparty_settlements ON invoices USING btree (organization_id, counterparty_id, own_company_id, currency) WHERE (NOT archived);

CREATE INDEX invoices_payment_candidates ON invoices USING btree (organization_id, direction, own_company_id, counterparty_id, currency, id) WHERE (NOT archived);

CREATE INDEX invoices_registry ON invoices USING btree (organization_id, direction, invoice_date, id);

CREATE INDEX payment_allocations_invoice ON payment_allocations USING btree (organization_id, invoice_id);

CREATE INDEX payments_counterparty_dates ON payments USING btree (organization_id, counterparty_id, payment_date, id) WHERE (NOT archived);

CREATE INDEX payments_counterparty_settlements ON payments USING btree (organization_id, counterparty_id, own_company_id, currency) WHERE (NOT archived);

CREATE INDEX payments_registry ON payments USING btree (organization_id, kind, payment_date, id);

CREATE INDEX service_charges_invoice_candidates ON service_charges USING btree (organization_id, counterparty_id, currency, contract_id, direction, id) WHERE (NOT archived);

CREATE INDEX service_charges_registry_date ON service_charges USING btree (organization_id, service_date, id);

CREATE INDEX service_charges_scope ON service_charges USING btree (organization_id, shipment_id, transportation_id, id);

ALTER TABLE ONLY exchange_rates
    ADD CONSTRAINT exchange_rates_requested_date_fkey FOREIGN KEY (requested_date) REFERENCES exchange_rate_days(requested_date);

ALTER TABLE ONLY invoice_service_charges
    ADD CONSTRAINT invoice_entries_organization_id_entry_id_fkey FOREIGN KEY (organization_id, service_charge_id) REFERENCES service_charges(organization_id, id);

ALTER TABLE ONLY invoice_service_charges
    ADD CONSTRAINT invoice_entries_organization_id_invoice_id_fkey FOREIGN KEY (organization_id, invoice_id) REFERENCES invoices(organization_id, id);

ALTER TABLE ONLY invoice_print_snapshots
    ADD CONSTRAINT invoice_print_snapshots_organization_id_invoice_id_fkey FOREIGN KEY (organization_id, invoice_id) REFERENCES invoices(organization_id, id);

ALTER TABLE ONLY payment_allocations
    ADD CONSTRAINT payment_allocations_organization_id_invoice_id_fkey FOREIGN KEY (organization_id, invoice_id) REFERENCES invoices(organization_id, id);

ALTER TABLE ONLY payment_allocations
    ADD CONSTRAINT payment_allocations_organization_id_payment_id_fkey FOREIGN KEY (organization_id, payment_id) REFERENCES payments(organization_id, id);

--
--
