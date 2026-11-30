-- $1 — организация.
-- $2 — идентификатор счёта.
-- $3 — время события из курсора (NULL для первой страницы).
-- $4 — тип сущности из курсора.
-- $5 — идентификатор сущности из курсора.
-- $6 — редакция из курсора.
-- $7 — лимит строк с учётом дополнительной строки для проверки следующей страницы.
-- $8 — признак включения истории связанных платежей.
WITH related_documents AS MATERIALIZED (
    -- GIN ищет только документы, когда-либо связанные с этой карточкой.
    SELECT DISTINCT entity_id
    FROM change_log
    WHERE organization_id = $1::UUID AND entity = 'payment' AND $8::BOOLEAN
      AND snapshot @> jsonb_build_object('allocations',
          jsonb_build_array(jsonb_build_object('invoice_id', $2::UUID)))
), related_revisions AS (
SELECT event.entity AS source, event.entity_id, event.revision, event.actor,
       event.actor_name, event.occurred_at, event.snapshot, previous.snapshot AS previous
FROM change_log AS event
LEFT JOIN change_log AS previous
    ON previous.organization_id = event.organization_id
   AND previous.entity = event.entity
   AND previous.entity_id = event.entity_id
   AND previous.revision = event.revision - 1
WHERE event.organization_id = $1::UUID AND event.entity = 'payment'
  AND event.entity_id IN (SELECT entity_id FROM related_documents)
), related_allocations AS (
    SELECT source, entity_id, revision, actor, actor_name, occurred_at, snapshot, previous,
        CASE WHEN snapshot#>>'{payment,archived}' = 'true' THEN 0
        ELSE COALESCE((
            SELECT (allocation->>'amount_minor')::BIGINT
            FROM jsonb_array_elements(snapshot->'allocations') AS allocation
            WHERE allocation->'invoice_id' = to_jsonb($2::UUID)
        ), 0) END AS allocated_minor,
        CASE WHEN previous#>>'{payment,archived}' = 'true' THEN 0
        ELSE COALESCE((
            SELECT (allocation->>'amount_minor')::BIGINT
            FROM jsonb_array_elements(previous->'allocations') AS allocation
            WHERE allocation->'invoice_id' = to_jsonb($2::UUID)
        ), 0) END AS previous_allocated_minor
    FROM related_revisions
), history AS (
SELECT event.entity AS source, event.entity_id, event.revision, event.actor,
       event.actor_name, event.occurred_at, event.snapshot, previous.snapshot AS previous
FROM change_log AS event
LEFT JOIN change_log AS previous
    ON previous.organization_id = event.organization_id
   AND previous.entity = event.entity
   AND previous.entity_id = event.entity_id
   AND previous.revision = event.revision - 1
WHERE event.organization_id = $1::UUID AND event.entity = 'invoice'
  AND event.entity_id = $2::UUID
UNION ALL
SELECT source, entity_id, revision, actor, actor_name, occurred_at, snapshot, previous
FROM related_allocations
WHERE (previous IS NOT NULL OR revision = 1)
  AND allocated_minor IS DISTINCT FROM previous_allocated_minor
)
SELECT source, entity_id, revision, actor, actor_name, occurred_at, snapshot, previous
FROM history
WHERE $3::TIMESTAMPTZ IS NULL
   OR (occurred_at, source, entity_id, revision)
      < ($3::TIMESTAMPTZ, $4::TEXT, $5::UUID, $6::BIGINT)
ORDER BY occurred_at DESC, source DESC, entity_id DESC, revision DESC
LIMIT $7;
