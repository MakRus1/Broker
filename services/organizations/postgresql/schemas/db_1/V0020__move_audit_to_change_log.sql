-- Журнал доступа переезжает из access_audit в общий журнал change_log (libs/audit).
-- Ключ сотрудника в журнале — его профиль (user_profiles.id), роли — новый uid.
-- Запроса в старом журнале нет: вместо него пишется снимок. Имени автора тоже нет.
ALTER TABLE organization_roles ADD COLUMN uid UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE organization_roles ADD CONSTRAINT organization_roles_uid_key UNIQUE (uid);

INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT audit.organization_id, entry.entity,
    -- Запись, сущность которой уже не найти, сохраняется с нулевым ключом.
    COALESCE(entry.entity_id, '00000000-0000-0000-0000-000000000000'::UUID),
    (audit.document->>'revision')::BIGINT, entry.action, audit.actor, '',
    audit.document, audit.document, audit.created_at
FROM access_audit AS audit
CROSS JOIN LATERAL (
    SELECT
        CASE split_part(audit.action, '.', 1)
            WHEN 'organization' THEN 'organization'
            WHEN 'member' THEN 'member'
            ELSE CASE WHEN audit.action = 'role.registry_default.updated'
                THEN 'registry_default' ELSE 'role' END
        END AS entity,
        CASE audit.action
            WHEN 'organization.created' THEN 'create_organization'
            WHEN 'organization.updated' THEN 'update_organization'
            WHEN 'member.created' THEN 'create_member'
            WHEN 'member.added' THEN 'add_member'
            WHEN 'member.updated' THEN 'update_member'
            WHEN 'member.profile_updated' THEN 'update_member_profile'
            WHEN 'role.created' THEN 'create_role'
            WHEN 'role.updated' THEN 'update_role'
            WHEN 'role.registry_default.updated' THEN 'update_registry_default'
            ELSE audit.action
        END AS action,
        CASE
            WHEN audit.action LIKE 'organization.%' THEN audit.organization_id
            WHEN audit.action LIKE 'member.%' THEN (
                SELECT identity.profile_id
                FROM memberships AS member
                JOIN user_identities AS identity
                    ON identity.issuer = member.issuer AND identity.subject = member.subject
                WHERE member.organization_id = audit.organization_id
                    AND member.subject = audit.document->>'subject'
                LIMIT 1)
            WHEN audit.action = 'role.registry_default.updated' THEN (
                SELECT role.uid FROM organization_roles AS role
                WHERE role.organization_id = audit.organization_id
                    AND role.id = audit.document->>'role')
            ELSE (
                SELECT role.uid FROM organization_roles AS role
                WHERE role.organization_id = audit.organization_id
                    AND role.id = audit.document->>'id')
        END AS entity_id
) AS entry
ORDER BY audit.id;

DROP TABLE access_audit;
