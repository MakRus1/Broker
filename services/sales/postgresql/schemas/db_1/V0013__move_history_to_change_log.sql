-- История карточек, контактов и запросов переезжает из sales_history в общий журнал
-- change_log (libs/audit). Имён авторов и запросов в старой истории нет: имя остаётся пустым,
-- вместо запроса пишется снимок. Действие восстанавливается по номеру редакции.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    occurred_at
)
SELECT organization_id, entity, id, revision,
    CASE
        WHEN entity = 'contact' AND revision = 1 THEN 'add_contact'
        WHEN revision = 1 THEN 'create_' || entity
        ELSE 'update_' || entity
    END,
    actor, '', snapshot, snapshot, created_at
FROM (
    SELECT organization_id,
        CASE entity WHEN 'cards' THEN 'card' WHEN 'contacts' THEN 'contact' ELSE 'inquiry' END
            AS entity,
        id, revision, actor, snapshot, created_at
    FROM sales_history
) AS history
ORDER BY created_at, entity, id, revision;

DROP TABLE sales_history;
