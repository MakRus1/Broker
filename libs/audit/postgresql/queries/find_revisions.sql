-- $1 — организация.
-- $2 — вид сущности.
-- $3 — идентификаторы сущностей.
-- $4 — редакции, парные идентификаторам.
-- Снимок сущности в каждой запрошенной редакции. Пары, которых нет в журнале, не попадают
-- в результат.
SELECT DISTINCT ON (entry.entity_id, entry.revision)
    entry.entity_id, entry.revision, entry.snapshot
FROM change_log AS entry
JOIN unnest($3::UUID[], $4::BIGINT[]) AS wanted(id, revision)
    ON entry.entity_id = wanted.id AND entry.revision = wanted.revision
WHERE entry.organization_id = $1::UUID AND entry.entity = $2::TEXT
ORDER BY entry.entity_id, entry.revision, entry.id DESC;
