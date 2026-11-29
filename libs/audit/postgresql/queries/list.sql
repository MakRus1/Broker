-- $1 — организация.
-- $2 — вид сущности.
-- $3 — идентификатор сущности.
-- $4 — действия, которые попадают в историю.
-- $5 — идентификатор записи, раньше которой читать (NULL для первой страницы).
-- $6 — максимальное число записей.
SELECT id, revision, action, actor, actor_name, request, snapshot, occurred_at
FROM change_log
WHERE organization_id = $1::UUID
  AND entity = $2::TEXT
  AND entity_id = $3::UUID
  AND action = ANY($4::TEXT[])
  AND ($5::BIGINT IS NULL OR id < $5::BIGINT)
ORDER BY id DESC
LIMIT $6::BIGINT;
