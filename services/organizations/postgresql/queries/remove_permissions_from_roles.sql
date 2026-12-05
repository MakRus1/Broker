-- $1 — коды удалённых прав, срок хранения которых истёк.
UPDATE organization_roles AS r
SET permissions = ARRAY(
        SELECT granted.code
        FROM unnest(r.permissions) WITH ORDINALITY AS granted(code, position)
        WHERE NOT granted.code = ANY($1::TEXT[])
        ORDER BY granted.position
    ),
    revision = r.revision + 1
WHERE r.permissions && $1::TEXT[]
RETURNING
    r.organization_id,
    ROW(r.id, r.name, r.description, r.permissions, r.revision)::public.organization_role_v1;
