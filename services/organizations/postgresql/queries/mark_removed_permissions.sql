-- $1 — сервис, каталог которого синхронизируется.
-- $2 — коды прав из каталога релиза сервиса.
-- Отметка ставится один раз: повторный деплой без права не продлевает срок хранения.
UPDATE permissions
SET removed_at = now()
WHERE owner = $1 AND removed_at IS NULL AND NOT code = ANY($2::TEXT[]);
