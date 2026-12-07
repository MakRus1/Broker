-- $1 — issuer токена пользователя.
-- $2 — subject пользователя.
-- Право действует, если выданы и действуют все его зависимости (permission_requirements).
SELECT ROW(ARRAY(SELECT p.code FROM permission_catalog p
             WHERE p.scope = 'platform' AND p.code = ANY(a.permissions)
               AND NOT EXISTS (
                   SELECT 1 FROM permission_requirements q
                   WHERE q.code = p.code
                     AND NOT EXISTS (
                         SELECT 1 FROM permission_catalog d
                         WHERE d.code = q.dependency AND d.code = ANY(a.permissions)))),
           a.revision)::public.platform_access_v1
FROM platform_access a WHERE a.issuer = $1 AND a.subject = $2;
