-- История перевозок переезжает из business_audit в общий журнал change_log (libs/audit).
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT
    organization_id,
    CASE WHEN action = 'ensure_created' THEN 'creation_operation' ELSE 'transportation' END,
    entity_id,
    CASE WHEN action = 'ensure_created' THEN NULL
        ELSE (document -> 'result' ->> 'revision')::BIGINT END,
    action,
    actor,
    COALESCE(document ->> 'actor_name', ''),
    document -> 'request',
    document -> 'result',
    occurred_at
FROM business_audit
ORDER BY id;

DROP TABLE business_audit;
DROP TYPE public.transportation_event_v2;
