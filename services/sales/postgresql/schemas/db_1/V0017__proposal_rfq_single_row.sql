-- Предложение и запрос ставок хранятся одной строкой, как остальные сущности: в таблице
-- только текущая редакция, изменения — в журнале change_log. Старые редакции больше
-- не читаются: котировка копируется в строку предложения вместе со сроком действия.
--
-- Журнал уже содержит каждую редакцию: V0016 перенёс туда историю, а сохранение пишет
-- запись на каждую редакцию. На случай пропуска редакция без записи дописывается
-- из таблицы перед удалением, чтобы не потерять её в истории.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot
)
SELECT row.organization_id, 'proposal', row.id, row.revision,
    CASE WHEN row.revision = 1 THEN 'create_proposal' ELSE 'update_proposal' END,
    '', '', row.document, row.document
FROM sales_proposals AS row
WHERE NOT EXISTS (
    SELECT 1 FROM change_log AS entry
    WHERE entry.organization_id = row.organization_id AND entry.entity = 'proposal'
        AND entry.entity_id = row.id AND entry.revision = row.revision
)
ORDER BY row.organization_id, row.id, row.revision;

INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot
)
SELECT row.organization_id, 'rfq', row.id, row.revision,
    CASE WHEN row.revision = 1 THEN 'create_rfq' ELSE 'update_rfq' END,
    '', '', row.document, row.document
FROM sales_rfqs AS row
WHERE NOT EXISTS (
    SELECT 1 FROM change_log AS entry
    WHERE entry.organization_id = row.organization_id AND entry.entity = 'rfq'
        AND entry.entity_id = row.id AND entry.revision = row.revision
)
ORDER BY row.organization_id, row.id, row.revision;

-- Согласованная редакция предложения — всегда текущая: согласованное предложение
-- не меняется. Ссылка остаётся на предложение, номер редакции хранится для проверки.
ALTER TABLE sales_inquiries DROP CONSTRAINT sales_accepted_proposal;

DELETE FROM sales_proposals AS row
USING sales_proposals AS newer
WHERE newer.organization_id = row.organization_id AND newer.id = row.id
    AND newer.revision > row.revision;
ALTER TABLE sales_proposals DROP CONSTRAINT sales_proposals_pkey;
ALTER TABLE sales_proposals ADD PRIMARY KEY (organization_id, id);
ALTER TABLE sales_inquiries ADD CONSTRAINT sales_accepted_proposal FOREIGN KEY
    (organization_id, accepted_proposal_id) REFERENCES sales_proposals (organization_id, id);

DELETE FROM sales_rfqs AS row
USING sales_rfqs AS newer
WHERE newer.organization_id = row.organization_id AND newer.id = row.id
    AND newer.revision > row.revision;
ALTER TABLE sales_rfqs DROP CONSTRAINT sales_rfqs_pkey;
ALTER TABLE sales_rfqs ADD PRIMARY KEY (organization_id, id);

-- Срок действия котировки теперь хранится в строке предложения (quote_source.valid_until):
-- согласование проверяет его, не читая RFQ. Для несогласованных предложений срок берётся
-- из снимка RFQ той редакции, на которую ссылается строка.
UPDATE sales_proposals AS proposal
SET document = jsonb_set(proposal.document, '{input,lines}', (
    SELECT jsonb_agg(
        CASE WHEN quote.valid_until IS NULL THEN line
            ELSE jsonb_set(line, '{quote_source,valid_until}', quote.valid_until) END
        ORDER BY position)
    FROM jsonb_array_elements(proposal.document->'input'->'lines')
        WITH ORDINALITY AS item(line, position)
    LEFT JOIN LATERAL (
        SELECT offer->'valid_until' AS valid_until
        FROM change_log AS entry,
            jsonb_array_elements(entry.snapshot->'input'->'quotes') AS offer
        WHERE entry.organization_id = proposal.organization_id AND entry.entity = 'rfq'
            AND entry.entity_id = (line->'quote_source'->>'rfq_id')::UUID
            AND entry.revision = (line->'quote_source'->>'revision')::BIGINT
            AND offer->>'id' = line->'quote_source'->>'quote_id'
            AND jsonb_typeof(offer->'valid_until') = 'string'
        ORDER BY entry.id DESC
        LIMIT 1
    ) AS quote ON line ? 'quote_source'
))
WHERE proposal.status <> 'accepted'
    AND jsonb_array_length(proposal.document->'input'->'lines') > 0;
