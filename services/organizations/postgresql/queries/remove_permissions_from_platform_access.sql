-- $1 — коды удалённых прав, срок хранения которых истёк.
-- $2 — идентификатор фоновой очистки для журнала платформенных прав.
WITH changed AS (
    UPDATE platform_access AS a
    SET permissions = ARRAY(
            SELECT granted.code
            FROM unnest(a.permissions) WITH ORDINALITY AS granted(code, position)
            WHERE NOT granted.code = ANY($1::TEXT[])
            ORDER BY granted.position
        ),
        revision = a.revision + 1
    WHERE a.permissions && $1::TEXT[]
    RETURNING a.issuer, a.subject, a.permissions, a.revision
)
INSERT INTO platform_access_audit (actor, issuer, subject, permissions, revision)
SELECT $2, issuer, subject, permissions, revision
FROM changed;
