-- История договоров переезжает из contract_history в общий журнал change_log (libs/audit).
-- Первая редакция — создание договора, остальные — изменения. Запрос в старой таблице не хранился.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, snapshot, occurred_at
)
SELECT
    organization_id,
    'contract',
    contract_id,
    revision,
    CASE WHEN revision = 1 THEN 'create_contract' ELSE 'update_contract' END,
    actor,
    '',
    snapshot,
    occurred_at
FROM contract_history
ORDER BY occurred_at, revision;

DROP TABLE contract_history;
