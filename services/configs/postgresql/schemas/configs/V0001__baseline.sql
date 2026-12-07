-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE TABLE config_draft_events (
    id bigint NOT NULL,
    draft_id bigint NOT NULL,
    event jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE config_draft_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME config_draft_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE config_drafts (
    id bigint NOT NULL,
    document jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE config_drafts ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME config_drafts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE config_revisions (
    revision bigint NOT NULL,
    configs jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);

ALTER TABLE config_revisions ALTER COLUMN revision ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME config_revisions_revision_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE config_versions (
    name text NOT NULL,
    revision bigint NOT NULL
);

ALTER TABLE ONLY config_draft_events
    ADD CONSTRAINT config_draft_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY config_drafts
    ADD CONSTRAINT config_drafts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY config_revisions
    ADD CONSTRAINT config_revisions_pkey PRIMARY KEY (revision);

ALTER TABLE ONLY config_versions
    ADD CONSTRAINT config_versions_pkey PRIMARY KEY (name);

CREATE INDEX config_draft_events_draft ON config_draft_events USING btree (draft_id, id);

CREATE UNIQUE INDEX config_drafts_active_name ON config_drafts USING btree (((document ->> 'config_name'::text))) WHERE ((document ->> 'status'::text) = 'draft'::text);

CREATE INDEX config_drafts_name ON config_drafts USING btree (((document ->> 'config_name'::text)), id DESC);

ALTER TABLE ONLY config_draft_events
    ADD CONSTRAINT config_draft_events_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES config_drafts(id);

--
--

-- Пустая ревизия 0: с неё начинается история публикаций.
INSERT INTO config_revisions (revision, configs) OVERRIDING SYSTEM VALUE VALUES (0, '{}'::jsonb);
