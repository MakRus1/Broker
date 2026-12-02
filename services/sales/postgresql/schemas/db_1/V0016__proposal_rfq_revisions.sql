-- Редакции предложений и запросов ставок остаются данными (на них ссылаются согласованный
-- запрос и котировки предложений), а история переезжает в общий журнал change_log.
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

ALTER TABLE sales_proposal_history RENAME TO sales_proposal_revisions;
ALTER TABLE sales_proposal_revisions DROP COLUMN actor, DROP COLUMN created_at;
ALTER TABLE sales_rfq_history RENAME TO sales_rfq_revisions;
ALTER TABLE sales_rfq_revisions DROP COLUMN actor, DROP COLUMN created_at;
ALTER INDEX sales_proposal_history_pkey RENAME TO sales_proposal_revisions_pkey;
ALTER TABLE sales_proposal_revisions RENAME CONSTRAINT sales_proposal_history_organization_id_id_fkey
    TO sales_proposal_revisions_organization_id_id_fkey;
ALTER INDEX sales_rfq_history_pkey RENAME TO sales_rfq_revisions_pkey;
ALTER TABLE sales_rfq_revisions RENAME CONSTRAINT sales_rfq_history_organization_id_id_fkey
    TO sales_rfq_revisions_organization_id_id_fkey;
