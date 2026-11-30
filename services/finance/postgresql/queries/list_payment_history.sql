-- $1 — организация.
-- $2 — идентификатор платежа.
-- $3 — время события из курсора (NULL для первой страницы).
-- $4 — тип сущности из курсора.
-- $5 — идентификатор сущности из курсора.
-- $6 — редакция из курсора.
-- $7 — лимит строк с учётом дополнительной строки для проверки следующей страницы.
-- $8 — признак доступа к истории платежа.
WITH history AS (
SELECT event.entity AS source, event.entity_id, event.revision, event.actor,
       event.actor_name, event.occurred_at, event.snapshot, previous.snapshot AS previous
FROM change_log AS event
LEFT JOIN change_log AS previous
    ON previous.organization_id = event.organization_id
   AND previous.entity = event.entity
   AND previous.entity_id = event.entity_id
   AND previous.revision = event.revision - 1
WHERE event.organization_id = $1::UUID AND event.entity = 'payment'
  AND event.entity_id = $2::UUID AND $8::BOOLEAN
)
SELECT source, entity_id, revision, actor, actor_name, occurred_at, snapshot, previous
FROM history
WHERE $3::TIMESTAMPTZ IS NULL
   OR (occurred_at, source, entity_id, revision)
      < ($3::TIMESTAMPTZ, $4::TEXT, $5::UUID, $6::BIGINT)
ORDER BY occurred_at DESC, source DESC, entity_id DESC, revision DESC
LIMIT $7;
