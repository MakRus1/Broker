-- Базовая схема базы. Собрана из всех прежних миграций 07.12.2026, когда данных еще не было.
-- Следующие изменения — новыми миграциями V0002 и далее.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';

CREATE TYPE member_v1 AS (
	subject text,
	username text,
	display_name text,
	email text,
	role text,
	enabled boolean,
	revision bigint
);

CREATE TYPE member_v2 AS (
	subject text,
	username text,
	display_name text,
	email text,
	role text,
	enabled boolean,
	revision bigint,
	last_name text,
	first_name text,
	middle_name text
);

CREATE TYPE organization_employee_v1 AS (
	subject text,
	display_name text
);

CREATE TYPE organization_employee_v2 AS (
	subject text,
	display_name text,
	username text
);

CREATE TYPE organization_role_v1 AS (
	id text,
	name text,
	description text,
	permissions text[],
	revision bigint
);

CREATE TYPE organization_v1 AS (
	id uuid,
	name text,
	enabled boolean,
	revision bigint
);

CREATE TYPE platform_access_v1 AS (
	permissions text[],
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

CREATE TABLE memberships (
    organization_id uuid NOT NULL,
    issuer text NOT NULL,
    subject text NOT NULL,
    username text NOT NULL,
    email text NOT NULL,
    role text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    revision bigint DEFAULT 1 NOT NULL
);

CREATE TABLE organization_roles (
    organization_id uuid NOT NULL,
    id text NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    permissions text[] NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    uid uuid DEFAULT gen_random_uuid() NOT NULL
);

CREATE TABLE organizations (
    id uuid NOT NULL,
    name text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT organizations_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 200)))
);

CREATE TABLE permissions (
    code text NOT NULL,
    owner text NOT NULL,
    name text NOT NULL,
    group_name text NOT NULL,
    scope text NOT NULL,
    requires text[] NOT NULL,
    removed_at timestamp with time zone,
    CONSTRAINT permissions_scope_check CHECK ((scope = ANY (ARRAY['organization'::text, 'platform'::text, 'service'::text])))
);

CREATE VIEW permission_catalog AS
 SELECT code,
    name,
    group_name,
    scope,
    requires
   FROM permissions
  WHERE (removed_at IS NULL);

CREATE VIEW permission_requirements AS
 WITH RECURSIVE permission_requirements(code, dependency) AS (
         SELECT p.code,
            required.code
           FROM (permission_catalog p
             CROSS JOIN LATERAL unnest(p.requires) required(code))
        UNION
         SELECT r.code,
            required.code
           FROM ((permission_requirements r
             JOIN permission_catalog p ON ((p.code = r.dependency)))
             CROSS JOIN LATERAL unnest(p.requires) required(code))
        )
 SELECT code,
    dependency
   FROM permission_requirements;

CREATE VIEW effective_memberships AS
 SELECT m.organization_id,
    m.issuer,
    m.subject,
    m.role,
    ARRAY( SELECT p.code
           FROM permission_catalog p
          WHERE ((p.scope = 'organization'::text) AND (p.code = ANY (r.permissions)) AND (NOT (EXISTS ( SELECT 1
                   FROM permission_requirements q
                  WHERE ((q.code = p.code) AND (NOT (EXISTS ( SELECT 1
                           FROM permission_catalog d
                          WHERE ((d.code = q.dependency) AND (d.code = ANY (r.permissions)))))))))))) AS permissions
   FROM ((memberships m
     JOIN organizations o ON ((o.id = m.organization_id)))
     JOIN organization_roles r ON (((r.organization_id = m.organization_id) AND (r.id = m.role))))
  WHERE (m.enabled AND o.enabled);

CREATE TABLE permission_replacements (
    old_code text NOT NULL,
    new_code text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE platform_access (
    issuer text NOT NULL,
    subject text NOT NULL,
    permissions text[] NOT NULL,
    revision bigint NOT NULL
);

CREATE TABLE platform_access_audit (
    id bigint NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    actor text NOT NULL,
    issuer text NOT NULL,
    subject text NOT NULL,
    permissions text[] NOT NULL,
    revision bigint NOT NULL
);

ALTER TABLE platform_access_audit ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME platform_access_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE role_registry_defaults (
    organization_id uuid NOT NULL,
    role text NOT NULL,
    registry text NOT NULL,
    value jsonb NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT role_registry_defaults_value_check CHECK ((jsonb_typeof(value) = 'object'::text))
);

CREATE TABLE user_identities (
    issuer text NOT NULL,
    subject text NOT NULL,
    profile_id uuid NOT NULL
);

CREATE TABLE user_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    display_name text NOT NULL,
    last_name text,
    first_name text,
    middle_name text
);

CREATE TABLE user_provisioning (
    request_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    actor text NOT NULL,
    payload jsonb NOT NULL,
    subject text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (organization_id, issuer, subject);

ALTER TABLE ONLY organization_roles
    ADD CONSTRAINT organization_roles_organization_id_name_key UNIQUE (organization_id, name);

ALTER TABLE ONLY organization_roles
    ADD CONSTRAINT organization_roles_pkey PRIMARY KEY (organization_id, id);

ALTER TABLE ONLY organization_roles
    ADD CONSTRAINT organization_roles_uid_key UNIQUE (uid);

ALTER TABLE ONLY organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY permission_replacements
    ADD CONSTRAINT permission_replacements_pkey PRIMARY KEY (old_code, new_code);

ALTER TABLE ONLY permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (code);

ALTER TABLE ONLY platform_access_audit
    ADD CONSTRAINT platform_access_audit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY platform_access
    ADD CONSTRAINT platform_access_pkey PRIMARY KEY (issuer, subject);

ALTER TABLE ONLY role_registry_defaults
    ADD CONSTRAINT role_registry_defaults_pkey PRIMARY KEY (organization_id, role, registry);

ALTER TABLE ONLY user_identities
    ADD CONSTRAINT user_identities_pkey PRIMARY KEY (issuer, subject);

ALTER TABLE ONLY user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY user_provisioning
    ADD CONSTRAINT user_provisioning_pkey PRIMARY KEY (request_id);

CREATE INDEX change_log_entity_idx ON change_log USING btree (organization_id, entity, entity_id, id);

CREATE INDEX change_log_related_idx ON change_log USING gin (related_ids);

CREATE INDEX memberships_identity ON memberships USING btree (issuer, subject, organization_id);

CREATE INDEX memberships_user_identity_idx ON memberships USING btree (issuer, subject);

CREATE INDEX organizations_registry_name_idx ON organizations USING btree (lower((name COLLATE "und-x-icu")) COLLATE "C", id);

CREATE INDEX organizations_registry_search_idx ON organizations USING gin (lower((name COLLATE "und-x-icu")) COLLATE "C" gin_trgm_ops);

CREATE INDEX permissions_owner_idx ON permissions USING btree (owner);

CREATE INDEX permissions_removed_at_idx ON permissions USING btree (removed_at) WHERE (removed_at IS NOT NULL);

CREATE INDEX user_identities_profile_idx ON user_identities USING btree (profile_id);

CREATE INDEX user_profiles_registry_name_idx ON user_profiles USING btree (lower((display_name COLLATE "und-x-icu")) COLLATE "C");

ALTER TABLE ONLY memberships
    ADD CONSTRAINT memberships_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);

ALTER TABLE ONLY memberships
    ADD CONSTRAINT memberships_role_fkey FOREIGN KEY (organization_id, role) REFERENCES organization_roles(organization_id, id);

ALTER TABLE ONLY memberships
    ADD CONSTRAINT memberships_user_identity_fk FOREIGN KEY (issuer, subject) REFERENCES user_identities(issuer, subject);

ALTER TABLE ONLY organization_roles
    ADD CONSTRAINT organization_roles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);

ALTER TABLE ONLY role_registry_defaults
    ADD CONSTRAINT role_registry_defaults_organization_id_role_fkey FOREIGN KEY (organization_id, role) REFERENCES organization_roles(organization_id, id);

ALTER TABLE ONLY user_identities
    ADD CONSTRAINT user_identities_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES user_profiles(id);

ALTER TABLE ONLY user_provisioning
    ADD CONSTRAINT user_provisioning_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);

--
--
