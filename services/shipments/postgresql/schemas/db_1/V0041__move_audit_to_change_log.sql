-- Аудит поставок переезжает из business_audit в общий журнал change_log (libs/audit).
-- Имя инициатора Shipments раньше не хранил.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT
    organization_id,
    CASE action
        WHEN 'create_shipment' THEN 'shipment'
        WHEN 'update_shipment' THEN 'shipment'
        WHEN 'add_item' THEN 'shipment_item'
        WHEN 'update_item' THEN 'shipment_item'
        WHEN 'create_operation' THEN 'creation_operation'
        WHEN 'update_shipment_rules' THEN 'shipment_rules'
        ELSE action
    END,
    entity_id,
    (document -> 'result' ->> 'revision')::BIGINT,
    action,
    actor,
    '',
    COALESCE(document -> 'request', document -> 'result'),
    document -> 'result',
    occurred_at
FROM business_audit
ORDER BY id;

DROP TABLE business_audit;
