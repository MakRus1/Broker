-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE COLLATION registry_number_order (provider = icu, locale = 'und-u-kn');

CREATE TYPE sales_planned_container_v1 AS (
	container_type_code text,
	container_ownership text,
	planned_quantity integer
);

CREATE TYPE sales_settings_v1 AS (
	revision bigint,
	stages jsonb,
	inquiry_number_template text,
	reset_number_yearly boolean
);

CREATE TABLE sales_inquiries (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    number text NOT NULL,
    customer_id uuid NOT NULL,
    manager_subject text NOT NULL,
    status text NOT NULL,
    cargo_description text,
    incoterms text,
    carriage_terms text,
    loading text,
    delivery_city text,
    delivery_country text,
    delivery_address text,
    ready_date date,
    desired_delivery_date date,
    note text,
    route_segments jsonb DEFAULT '[]'::jsonb NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    shipment_id uuid,
    conversion jsonb,
    conversion_error text,
    accepted_proposal_id uuid,
    accepted_proposal_revision bigint,
    contact_id uuid,
    planned_containers sales_planned_container_v1[],
    CONSTRAINT sales_inquiries_check CHECK (((desired_delivery_date IS NULL) OR (ready_date IS NULL) OR (desired_delivery_date >= ready_date))),
    CONSTRAINT sales_inquiries_check1 CHECK (((shipment_id IS NULL) OR (conversion IS NOT NULL))),
    CONSTRAINT sales_inquiries_revision_check CHECK ((revision > 0)),
    CONSTRAINT sales_inquiries_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'in_progress'::text, 'agreed'::text, 'rejected'::text])))
);

CREATE FUNCTION sales_inquiry_document(value sales_inquiries) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
    SELECT jsonb_strip_nulls(
        (to_jsonb(value) - 'conversion')
        || jsonb_build_object(
            'converting', value.conversion IS NOT NULL
                AND value.shipment_id IS NULL
                AND value.conversion_error IS NULL
        )
    )
$$;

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
    value bigint NOT NULL,
    CONSTRAINT document_number_counters_value_check CHECK ((value > 0))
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

CREATE TABLE sales_card_action_sources (
    organization_id uuid NOT NULL,
    card_id uuid NOT NULL,
    contact_id uuid NOT NULL
);

CREATE TABLE sales_cards (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    customer_id uuid NOT NULL,
    manager_subject text NOT NULL,
    stage_id uuid NOT NULL,
    source text,
    note text,
    next_action text,
    next_action_date date,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT sales_cards_revision_check CHECK ((revision > 0))
);

CREATE TABLE sales_contacts (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    card_id uuid NOT NULL,
    kind text NOT NULL,
    contact_date date NOT NULL,
    result text NOT NULL,
    author_subject text NOT NULL,
    author_issuer text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    next_action text,
    next_action_date date,
    request jsonb NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT sales_contacts_kind_check CHECK ((kind = ANY (ARRAY['call'::text, 'email'::text, 'meeting'::text, 'other'::text])))
);

CREATE TABLE sales_proposals (
    organization_id uuid NOT NULL,
    inquiry_id uuid NOT NULL,
    id uuid NOT NULL,
    revision bigint NOT NULL,
    status text NOT NULL,
    document jsonb NOT NULL,
    CONSTRAINT sales_proposals_revision_check CHECK ((revision > 0)),
    CONSTRAINT sales_proposals_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'offered'::text, 'accepted'::text])))
);

CREATE TABLE sales_rfqs (
    organization_id uuid NOT NULL,
    id uuid NOT NULL,
    inquiry_id uuid NOT NULL,
    revision bigint NOT NULL,
    document jsonb NOT NULL,
    CONSTRAINT sales_rfqs_revision_check CHECK ((revision > 0))
);

CREATE TABLE sales_settings (
    organization_id uuid NOT NULL,
    revision bigint NOT NULL,
    stages jsonb NOT NULL,
    inquiry_number_template text DEFAULT 'ENQ-{sequence}'::text NOT NULL,
    reset_number_yearly boolean DEFAULT false NOT NULL,
    CONSTRAINT sales_settings_revision_check CHECK ((revision > 0))
);

ALTER TABLE ONLY change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY document_number_counters
    ADD CONSTRAINT document_number_counters_pkey PRIMARY KEY (organization_id, kind, period);

ALTER TABLE ONLY outbox
    ADD CONSTRAINT outbox_pkey PRIMARY KEY (id);

ALTER TABLE ONLY outbox
    ADD CONSTRAINT outbox_topic_message_key_key UNIQUE (topic, message_key);

ALTER TABLE ONLY sales_card_action_sources
    ADD CONSTRAINT sales_card_action_sources_pkey PRIMARY KEY (organization_id, card_id);

ALTER TABLE ONLY sales_cards
    ADD CONSTRAINT sales_cards_organization_id_customer_id_key UNIQUE (organization_id, customer_id);

ALTER TABLE ONLY sales_cards
    ADD CONSTRAINT sales_cards_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY sales_contacts
    ADD CONSTRAINT sales_contacts_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY sales_inquiries
    ADD CONSTRAINT sales_inquiries_organization_id_shipment_id_key UNIQUE (organization_id, shipment_id);

ALTER TABLE ONLY sales_inquiries
    ADD CONSTRAINT sales_inquiries_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY sales_proposals
    ADD CONSTRAINT sales_proposals_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY sales_rfqs
    ADD CONSTRAINT sales_rfqs_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY sales_settings
    ADD CONSTRAINT sales_settings_pkey PRIMARY KEY (organization_id);

CREATE INDEX change_log_entity_idx ON change_log USING btree (organization_id, entity, entity_id, id);

CREATE INDEX change_log_related_idx ON change_log USING gin (related_ids);

CREATE INDEX outbox_due_idx ON outbox USING btree (topic, available_at, id);

CREATE INDEX sales_cards_customer ON sales_cards USING btree (organization_id, customer_id, id);

CREATE INDEX sales_contacts_card_history ON sales_contacts USING btree (organization_id, card_id, contact_date DESC, created_at DESC, id DESC);

CREATE INDEX sales_inquiries_customer ON sales_inquiries USING btree (organization_id, customer_id, id);

CREATE INDEX sales_inquiries_number_idx ON sales_inquiries USING btree (organization_id, lower((number COLLATE "und-x-icu")) COLLATE registry_number_order, id);

CREATE INDEX sales_proposals_inquiry ON sales_proposals USING btree (organization_id, inquiry_id, id);

CREATE INDEX sales_rfqs_inquiry ON sales_rfqs USING btree (organization_id, inquiry_id, id);

ALTER TABLE ONLY sales_inquiries
    ADD CONSTRAINT sales_accepted_proposal FOREIGN KEY (organization_id, accepted_proposal_id) REFERENCES sales_proposals(organization_id, id);

ALTER TABLE ONLY sales_card_action_sources
    ADD CONSTRAINT sales_card_action_sources_organization_id_card_id_fkey FOREIGN KEY (organization_id, card_id) REFERENCES sales_cards(organization_id, id);

ALTER TABLE ONLY sales_card_action_sources
    ADD CONSTRAINT sales_card_action_sources_organization_id_contact_id_fkey FOREIGN KEY (organization_id, contact_id) REFERENCES sales_contacts(organization_id, id);

ALTER TABLE ONLY sales_contacts
    ADD CONSTRAINT sales_contacts_organization_id_card_id_fkey FOREIGN KEY (organization_id, card_id) REFERENCES sales_cards(organization_id, id);

ALTER TABLE ONLY sales_proposals
    ADD CONSTRAINT sales_proposals_organization_id_inquiry_id_fkey FOREIGN KEY (organization_id, inquiry_id) REFERENCES sales_inquiries(organization_id, id);

ALTER TABLE ONLY sales_rfqs
    ADD CONSTRAINT sales_rfqs_organization_id_inquiry_id_fkey FOREIGN KEY (organization_id, inquiry_id) REFERENCES sales_inquiries(organization_id, id);

--
--
