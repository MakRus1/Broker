-- История договоров переезжает из contract_history в общий журнал change_log (libs/audit).
-- Первая редакция — создание договора, остальные — изменения. Запрос в старой таблице не хранился,
-- вместо него пишется сохранённый договор: запрос сохранения содержит те же поля.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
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
    snapshot,
    occurred_at
FROM contract_history
ORDER BY occurred_at, revision;

DROP TABLE contract_history;
