-- $1 — прежние коды переименованных прав.
-- $2 — новые коды, в том же порядке.
-- Роль с прежним кодом получает новый; прежний остаётся до фоновой очистки.
WITH additions AS (
    SELECT r.organization_id, r.id,
        ARRAY(
            SELECT DISTINCT pair.new_code
            FROM unnest($1::TEXT[], $2::TEXT[]) AS pair(old_code, new_code)
            WHERE pair.old_code = ANY(r.permissions) AND NOT pair.new_code = ANY(r.permissions)
            ORDER BY pair.new_code
        ) AS codes
    FROM organization_roles AS r
    WHERE r.permissions && $1::TEXT[]
)
UPDATE organization_roles AS r
SET permissions = r.permissions || additions.codes,
    revision = r.revision + 1
FROM additions
WHERE r.organization_id = additions.organization_id AND r.id = additions.id
  AND cardinality(additions.codes) > 0
RETURNING
    r.organization_id,
    ROW(r.id, r.name, r.description, r.permissions, r.revision)::public.organization_role_v1;
