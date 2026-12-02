-- История предложений и запросов ставок переезжает в общий журнал change_log, а редакции
-- (на них ссылаются согласованный запрос и котировки предложений) — в таблицы самих сущностей.
-- Имён авторов и запросов в старой истории нет: имя остаётся пустым, вместо запроса пишется
-- снимок. Действие восстанавливается по номеру редакции и смене статуса предложения.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT organization_id, entity, id, revision, action, actor, '', snapshot, snapshot, created_at
FROM (
    SELECT organization_id, 'proposal' AS entity, id, revision, actor, snapshot, created_at,
        CASE
            WHEN revision = 1 THEN 'create_proposal'
            WHEN snapshot->>'status' IS DISTINCT FROM LAG(snapshot->>'status') OVER (
                PARTITION BY organization_id, id ORDER BY revision)
                THEN CASE snapshot->>'status'
                    WHEN 'offered' THEN 'offer_proposal'
                    WHEN 'accepted' THEN 'accept_proposal'
                    ELSE 'update_proposal'
                END
            ELSE 'update_proposal'
        END AS action
    FROM sales_proposal_history
    UNION ALL
    SELECT organization_id, 'rfq', id, revision, actor, snapshot, created_at,
        CASE WHEN revision = 1 THEN 'create_rfq' ELSE 'update_rfq' END
    FROM sales_rfq_history
) AS history
ORDER BY created_at, entity, id, revision;

-- Все редакции лежат в таблице сущности с ключом (организация, id, редакция); текущая —
-- последняя. Сохранение добавляет редакцию, конфликт редакций — конфликт ключа.
ALTER TABLE sales_inquiries DROP CONSTRAINT sales_accepted_proposal;
ALTER TABLE sales_proposal_history DROP CONSTRAINT sales_proposal_history_organization_id_id_fkey;
ALTER TABLE sales_proposals DROP CONSTRAINT sales_proposals_pkey;
INSERT INTO sales_proposals (organization_id, inquiry_id, id, revision, status, document)
SELECT history.organization_id, current.inquiry_id, history.id, history.revision,
    history.snapshot->>'status', history.snapshot
FROM sales_proposal_history AS history
JOIN sales_proposals AS current
    ON current.organization_id = history.organization_id AND current.id = history.id
WHERE history.revision < current.revision;
ALTER TABLE sales_proposals ADD PRIMARY KEY (organization_id, id, revision);
DROP TABLE sales_proposal_history;
ALTER TABLE sales_inquiries ADD CONSTRAINT sales_accepted_proposal FOREIGN KEY
    (organization_id, accepted_proposal_id, accepted_proposal_revision)
    REFERENCES sales_proposals (organization_id, id, revision);

ALTER TABLE sales_rfq_history DROP CONSTRAINT sales_rfq_history_organization_id_id_fkey;
ALTER TABLE sales_rfqs DROP CONSTRAINT sales_rfqs_pkey;
INSERT INTO sales_rfqs (organization_id, id, inquiry_id, revision, document)
SELECT history.organization_id, history.id, current.inquiry_id, history.revision,
    history.snapshot
FROM sales_rfq_history AS history
JOIN sales_rfqs AS current
    ON current.organization_id = history.organization_id AND current.id = history.id
WHERE history.revision < current.revision;
ALTER TABLE sales_rfqs ADD PRIMARY KEY (organization_id, id, revision);
DROP TABLE sales_rfq_history;
