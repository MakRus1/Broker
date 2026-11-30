-- $1 — организация.
-- $2 — вид сущности.
-- $3 — идентификатор сущности.
-- $4 — действия, которые попадают в историю.
-- $5 — идентификатор записи, раньше которой читать (NULL для первой страницы).
-- $6 — максимальное число записей.
-- В историю попадают записи самой сущности и записи других сущностей, связанные с ней
-- (related_ids). before — снимок предыдущей записи той же сущности, даже если она за
-- границей страницы.
SELECT
    entry.id, entry.entity, entry.entity_id, entry.revision, entry.action, entry.actor,
    entry.actor_name, entry.request, entry.snapshot AS after, previous.snapshot AS before,
    entry.occurred_at
FROM change_log AS entry
LEFT JOIN LATERAL (
    SELECT snapshot
    FROM change_log
    WHERE organization_id = entry.organization_id
      AND entity = entry.entity
      AND entity_id = entry.entity_id
      AND action = ANY($4::TEXT[])
      AND id < entry.id
    ORDER BY id DESC
    LIMIT 1
) AS previous ON TRUE
WHERE entry.organization_id = $1::UUID
  AND ((entry.entity = $2::TEXT AND entry.entity_id = $3::UUID)
       OR entry.related_ids @> ARRAY[$3::UUID])
  AND entry.action = ANY($4::TEXT[])
  AND ($5::BIGINT IS NULL OR entry.id < $5::BIGINT)
ORDER BY entry.id DESC
LIMIT $6::BIGINT;
