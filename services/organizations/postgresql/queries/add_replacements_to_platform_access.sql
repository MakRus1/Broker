-- $1 — прежние коды переименованных прав.
-- $2 — новые коды, в том же порядке.
-- $3 — идентификатор переноса для журнала платформенных прав.
WITH additions AS (
    SELECT a.issuer, a.subject,
        ARRAY(
            SELECT DISTINCT pair.new_code
            FROM unnest($1::TEXT[], $2::TEXT[]) AS pair(old_code, new_code)
            WHERE pair.old_code = ANY(a.permissions) AND NOT pair.new_code = ANY(a.permissions)
            ORDER BY pair.new_code
        ) AS codes
    FROM platform_access AS a
    WHERE a.permissions && $1::TEXT[]
),
changed AS (
    UPDATE platform_access AS a
    SET permissions = a.permissions || additions.codes,
        revision = a.revision + 1
    FROM additions
    WHERE a.issuer = additions.issuer AND a.subject = additions.subject
      AND cardinality(additions.codes) > 0
    RETURNING a.issuer, a.subject, a.permissions, a.revision
)
INSERT INTO platform_access_audit (actor, issuer, subject, permissions, revision)
SELECT $3, issuer, subject, permissions, revision
FROM changed;
