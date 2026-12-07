-- Действующие права учитывают зависимости: право, у которого не выдана или не действует
-- хотя бы одна прямая или транзитивная зависимость, не действует. Раньше это считал
-- middleware каждого сервиса по своему снимку каталога, а сессия BFF получала права без
-- учёта зависимостей. Теперь права считаются в одном месте для всех потребителей.

-- Транзитивные зависимости действующих прав. UNION завершает рекурсию и на цикле между
-- каталогами разных сервисов (такой цикл запрещает CI, но Organizations его не видит).
-- Зависимость, которой нет в каталоге, остаётся в списке: её нельзя выполнить.
CREATE RECURSIVE VIEW permission_requirements (code, dependency) AS
SELECT p.code, required.code
FROM permission_catalog AS p
CROSS JOIN LATERAL unnest(p.requires) AS required(code)
UNION
SELECT r.code, required.code
FROM permission_requirements AS r
JOIN permission_catalog AS p ON p.code = r.dependency
CROSS JOIN LATERAL unnest(p.requires) AS required(code);

-- Столбцы не меняются: старые реплики читают представление как раньше.
CREATE OR REPLACE VIEW effective_memberships AS
SELECT m.organization_id, m.issuer, m.subject, m.role,
    ARRAY(SELECT p.code FROM permission_catalog p
          WHERE p.scope = 'organization' AND p.code = ANY(r.permissions)
            AND NOT EXISTS (
                SELECT 1 FROM permission_requirements q
                WHERE q.code = p.code
                  AND NOT EXISTS (
                      SELECT 1 FROM permission_catalog d
                      WHERE d.code = q.dependency AND d.code = ANY(r.permissions)))) AS permissions
FROM memberships m
JOIN organizations o ON o.id = m.organization_id
JOIN organization_roles r ON r.organization_id = m.organization_id AND r.id = m.role
WHERE m.enabled AND o.enabled;
