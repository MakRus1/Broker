-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE TABLE localization_catalogs (
    locale text NOT NULL,
    messages jsonb NOT NULL,
    revision bigint NOT NULL,
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT localization_catalogs_locale_check CHECK ((locale = ANY (ARRAY['ru'::text, 'en'::text]))),
    CONSTRAINT localization_catalogs_messages_check CHECK (((jsonb_typeof(messages) = 'object'::text) AND (octet_length((messages)::text) <= 2097152))),
    CONSTRAINT localization_catalogs_revision_check CHECK ((revision > 0))
);

CREATE TABLE localization_editor (
    scope text NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    published_revision bigint DEFAULT 0 NOT NULL,
    draft jsonb,
    CONSTRAINT localization_editor_draft_check CHECK (((draft IS NULL) OR (jsonb_typeof(draft) = 'object'::text))),
    CONSTRAINT localization_editor_published_revision_check CHECK ((published_revision >= 0)),
    CONSTRAINT localization_editor_version_check CHECK ((version >= 0))
);

CREATE TABLE localization_source (
    key text NOT NULL,
    ru text NOT NULL,
    en text NOT NULL,
    parameters text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE organization_localization_catalogs (
    organization_id uuid NOT NULL,
    locale text NOT NULL,
    messages jsonb NOT NULL,
    revision bigint NOT NULL,
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_localization_catalogs_locale_check CHECK ((locale = ANY (ARRAY['ru'::text, 'en'::text]))),
    CONSTRAINT organization_localization_catalogs_messages_check CHECK (((jsonb_typeof(messages) = 'object'::text) AND (octet_length((messages)::text) <= 2097152))),
    CONSTRAINT organization_localization_catalogs_revision_check CHECK ((revision > 0))
);

ALTER TABLE ONLY localization_catalogs
    ADD CONSTRAINT localization_catalogs_pkey PRIMARY KEY (locale);

ALTER TABLE ONLY localization_editor
    ADD CONSTRAINT localization_editor_pkey PRIMARY KEY (scope);

ALTER TABLE ONLY localization_source
    ADD CONSTRAINT localization_source_pkey PRIMARY KEY (key);

ALTER TABLE ONLY organization_localization_catalogs
    ADD CONSTRAINT organization_localization_catalogs_pkey PRIMARY KEY (organization_id, locale);

--
--
