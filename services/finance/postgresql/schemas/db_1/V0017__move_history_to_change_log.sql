-- Журналы редакций меток, услуг, счетов и платежей переезжают в общий журнал change_log
-- (libs/audit). Имя автора переходит из снимка в колонку actor_name. Запросов в старых
-- журналах нет, вместо них пишется снимок.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT organization_id, entity, entity_id, revision,
    CASE WHEN revision = 1 THEN 'create_' ELSE 'update_' END || entity,
    actor, COALESCE(snapshot ->> 'actor_name', ''), snapshot - 'actor_name',
    snapshot - 'actor_name', occurred_at
FROM (
    SELECT organization_id, 'financial_label' AS entity, label_id AS entity_id, revision, actor,
        snapshot, occurred_at
    FROM financial_label_history
    UNION ALL
    SELECT organization_id, 'service_charge', service_charge_id, revision, actor, snapshot,
        occurred_at
    FROM service_charge_history
    UNION ALL
    SELECT organization_id, 'invoice', invoice_id, revision, actor, snapshot, occurred_at
    FROM invoice_history
    UNION ALL
    SELECT organization_id, 'payment', payment_id, revision, actor, snapshot, changed_at
    FROM payment_history
) AS history
ORDER BY occurred_at, entity, entity_id, revision;

DROP TABLE financial_label_history;
DROP TABLE service_charge_history;
DROP TABLE invoice_history;
DROP TABLE payment_history;

-- Поиск платежей и счетов, когда-либо связанных с документом (история связей).
CREATE INDEX change_log_snapshot_references ON change_log USING GIN (snapshot jsonb_path_ops)
    WHERE entity IN ('invoice', 'payment');
