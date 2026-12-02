-- $1 — организация.
-- $2 — идентификаторы запросов ставок.
-- $3 — номера редакций, попарно с $2.
SELECT history.id, history.revision, history.snapshot
FROM unnest($2::UUID[], $3::BIGINT[]) AS wanted(id, revision)
JOIN sales_rfq_revisions AS history
    ON history.organization_id = $1::UUID
   AND history.id = wanted.id
   AND history.revision = wanted.revision;
