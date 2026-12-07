-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE TABLE notification_events (
    producer text NOT NULL,
    organization_id uuid NOT NULL,
    event_id text NOT NULL,
    event_type text NOT NULL,
    event_version integer NOT NULL,
    payload jsonb NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_events_event_version_check CHECK ((event_version > 0))
);

CREATE TABLE notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    recipient_issuer text NOT NULL,
    recipient_subject text NOT NULL,
    entity_id uuid NOT NULL,
    entity_number text NOT NULL,
    entity_revision bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone,
    dismissed_at timestamp with time zone,
    event_type text NOT NULL,
    CONSTRAINT notifications_event_type_check CHECK ((event_type = ANY (ARRAY['shipment.route_changed'::text, 'shipment.created'::text, 'sales.inquiry.shipment_creation_failed'::text, 'sales.rfq.assigned'::text, 'sales.rfq.ready'::text])))
);

ALTER TABLE ONLY notification_events
    ADD CONSTRAINT notification_events_pkey PRIMARY KEY (producer, organization_id, event_id);

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_organization_id_recipient_issuer_recipient_su_key UNIQUE (organization_id, recipient_issuer, recipient_subject, entity_id, entity_revision, event_type);

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

CREATE INDEX notifications_recipient_history ON notifications USING btree (organization_id, recipient_issuer, recipient_subject, created_at DESC, id DESC);

--
--
