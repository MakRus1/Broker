-- $1 — организация.
-- $2 — идентификаторы запросов ставок.
-- $3 — номера редакций, попарно с $2.
SELECT rfq.id, rfq.revision, rfq.document
FROM unnest($2::UUID[], $3::BIGINT[]) AS wanted(id, revision)
JOIN sales_rfqs AS rfq
    ON rfq.organization_id = $1::UUID
   AND rfq.id = wanted.id
   AND rfq.revision = wanted.revision;
