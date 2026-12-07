-- $1 — сервис, каталог которого синхронизирован.
-- Роли, у которых право сервиса выдано, но не действует из-за невыполненной зависимости.
-- Список для отчёта деплоя, поэтому ограничен.
SELECT role.organization_id, role.id, granted.code,
    ARRAY(
        SELECT q.dependency FROM permission_requirements AS q
        WHERE q.code = granted.code
          AND NOT EXISTS (
              SELECT 1 FROM permission_catalog AS d
              WHERE d.code = q.dependency AND d.code = ANY(role.permissions))
        ORDER BY q.dependency
    ) AS missing
FROM organization_roles AS role
JOIN permissions AS granted
    ON granted.code = ANY(role.permissions)
    AND granted.owner = $1 AND granted.removed_at IS NULL AND granted.scope = 'organization'
WHERE EXISTS (
    SELECT 1 FROM permission_requirements AS q
    WHERE q.code = granted.code
      AND NOT EXISTS (
          SELECT 1 FROM permission_catalog AS d
          WHERE d.code = q.dependency AND d.code = ANY(role.permissions)))
ORDER BY role.organization_id, role.id, granted.code
LIMIT 200;
