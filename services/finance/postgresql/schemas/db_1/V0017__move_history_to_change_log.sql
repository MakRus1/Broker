-- Журналы редакций меток, услуг, счетов и платежей переезжают в общий журнал change_log
-- (libs/audit). Имя автора переходит из снимка в колонку actor_name. Запросов в старых
-- журналах нет, вместо них пишется снимок.
-- related_ids — документы, в историю которых попадает запись:
-- у платежа — счета, оплата которых изменилась; у счёта — услуги, которые вошли в него или
-- вышли из него. Архивный документ не оплачивает и не включает ничего. Записи без
-- предыдущей редакции (кроме первой) связей не получают: сравнить их не с чем.
WITH history AS (
    SELECT organization_id, 'financial_label' AS entity, label_id AS entity_id, revision,
        actor, snapshot, NULL::JSONB AS previous, occurred_at
    FROM financial_label_history
    UNION ALL
    SELECT organization_id, 'service_charge', service_charge_id, revision, actor, snapshot,
        NULL, occurred_at
    FROM service_charge_history
    UNION ALL
    SELECT event.organization_id, 'invoice', event.invoice_id, event.revision, event.actor,
        event.snapshot, previous.snapshot, event.occurred_at
    FROM invoice_history AS event
    LEFT JOIN invoice_history AS previous
        ON previous.organization_id = event.organization_id
       AND previous.invoice_id = event.invoice_id
       AND previous.revision = event.revision - 1
    UNION ALL
    SELECT event.organization_id, 'payment', event.payment_id, event.revision, event.actor,
        event.snapshot, previous.snapshot, event.changed_at
    FROM payment_history AS event
    LEFT JOIN payment_history AS previous
        ON previous.organization_id = event.organization_id
       AND previous.payment_id = event.payment_id
       AND previous.revision = event.revision - 1
), linked AS (
    SELECT history.*,
        CASE
            WHEN entity = 'payment' THEN 'allocations'
            WHEN entity = 'invoice' THEN 'charges'
        END AS links,
        CASE
            WHEN entity = 'payment' THEN '{payment,archived}'
            WHEN entity = 'invoice' THEN '{invoice,archived}'
        END::TEXT[] AS archived
    FROM history
)
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    related_ids, occurred_at
)
SELECT organization_id, entity, entity_id, revision,
    CASE WHEN revision = 1 THEN 'create_' ELSE 'update_' END || entity,
    actor, COALESCE(snapshot ->> 'actor_name', ''), snapshot - 'actor_name',
    snapshot - 'actor_name',
    CASE WHEN links IS NULL OR (previous IS NULL AND revision <> 1) THEN '{}'::UUID[]
    ELSE ARRAY(
        -- Связь — пара «документ, сумма» (у услуг в счёте сумма не учитывается).
        WITH current_links AS (
            SELECT (item ->> CASE WHEN links = 'allocations' THEN 'invoice_id' ELSE 'id' END)::UUID AS id,
                item ->> 'amount_minor' AS amount
            FROM jsonb_array_elements(CASE WHEN snapshot #>> archived = 'true' THEN '[]'::JSONB
                ELSE COALESCE(snapshot -> links, '[]'::JSONB) END) AS item
        ), previous_links AS (
            SELECT (item ->> CASE WHEN links = 'allocations' THEN 'invoice_id' ELSE 'id' END)::UUID AS id,
                item ->> 'amount_minor' AS amount
            FROM jsonb_array_elements(CASE WHEN previous IS NULL OR previous #>> archived = 'true'
                THEN '[]'::JSONB ELSE COALESCE(previous -> links, '[]'::JSONB) END) AS item
        )
        SELECT DISTINCT id FROM (
            (SELECT id, CASE WHEN links = 'allocations' THEN amount END FROM current_links
             EXCEPT
             SELECT id, CASE WHEN links = 'allocations' THEN amount END FROM previous_links)
            UNION ALL
            (SELECT id, CASE WHEN links = 'allocations' THEN amount END FROM previous_links
             EXCEPT
             SELECT id, CASE WHEN links = 'allocations' THEN amount END FROM current_links)
        ) AS changed
    ) END,
    occurred_at
FROM linked
ORDER BY occurred_at, entity, entity_id, revision;

DROP TABLE financial_label_history;
DROP TABLE service_charge_history;
DROP TABLE invoice_history;
DROP TABLE payment_history;
