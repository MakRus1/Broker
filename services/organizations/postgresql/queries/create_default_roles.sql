-- $1 — организация.
-- Администратор получает все действующие права организации на момент её создания:
-- он управляет ролями и всё равно может выдать себе любое право.
INSERT INTO organization_roles (organization_id, id, name, description, permissions)
VALUES
    ($1::UUID, 'administrator', 'Администратор организации', 'Управляет сотрудниками, ролями и всеми данными организации',
        ARRAY(SELECT code FROM permission_catalog WHERE scope = 'organization' ORDER BY code)),
    ($1::UUID, 'operator', 'Оператор', 'Читает и изменяет логистические данные',
        ARRAY['transport_locations.read', 'organizations.read_employees', 'shipments.read', 'shipments.write', 'shipments.create', 'shipments.create_transportations', 'transportations.read', 'transportations.write', 'counterparties.read', 'counterparties.write']),
    ($1::UUID, 'viewer', 'Наблюдатель', 'Читает логистические данные',
        ARRAY['transport_locations.read', 'organizations.read_employees', 'shipments.read', 'transportations.read', 'counterparties.read']);
