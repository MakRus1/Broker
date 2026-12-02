-- Аудит контрагентов и счетов переезжает из business_audit в общий журнал change_log (libs/audit).
-- Снимок «до» больше не хранится: история берёт его из предыдущей записи.
-- У самых старых записей нет запроса, вместо него пишется результат.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT
    organization_id,
    CASE WHEN action = 'save_bank_account' THEN 'bank_account' ELSE 'counterparty' END,
    entity_id,
    (document -> 'result' ->> 'revision')::BIGINT,
    action,
    actor,
    COALESCE(document ->> 'actor_name', ''),
    COALESCE(document -> 'request', document -> 'result'),
    document -> 'result',
    occurred_at
FROM business_audit
ORDER BY id;

DROP TABLE business_audit;
DROP TYPE public.counterparty_event_v2;
