-- Создание поставки из запроса теперь отдельное составное право. Роли, у которых уже были
-- изменение продаж и создание поставок, сохраняют эту возможность.
UPDATE organization_roles
SET permissions = array_append(permissions, 'sales.create_shipment'), revision = revision + 1
WHERE permissions @> ARRAY['sales.write', 'shipments.create']
    AND NOT permissions @> ARRAY['sales.create_shipment'];
