"""Проверка переноса старых данных в отдельной схеме с откатом после теста."""

import json

ORGANIZATION = '11111111-1111-4111-8111-111111111111'
ENTITY = '22222222-2222-4222-8222-222222222222'
ITEM = '33333333-3333-4333-8333-333333333333'


def check_naming_migration(db, service_source_dir):
    directory = service_source_dir / 'postgresql/schemas/db_1'
    migration = next(directory.glob('*__clarify_organization_and_route_names.sql'))
    # Миграция терминологии в Counterparties идёт четвёртой.
    count = 3
    with db.cursor() as cursor:
        cursor.execute('BEGIN')
        try:
            cursor.execute('CREATE SCHEMA naming_migration')
            cursor.execute('SET LOCAL search_path = naming_migration, public')
            for path in sorted(directory.glob('V*.sql'))[:count]:
                cursor.execute(path.read_text().replace('public.', 'naming_migration.'))
            cursor.execute(
                'INSERT INTO tenant_memberships VALUES (%s,%s,%s)',
                ('issuer', 'subject', ORGANIZATION),
            )
            document = {
                'request': {
                    'leg_id': ITEM,
                    'legs': [{'id': ITEM}],
                    'tenant_id': ORGANIZATION,
                    'reason': 'Строка с ключом "legs": [] остаётся текстом',
                },
                'result': {'legs': [{'id': ITEM}], 'revision': 2},
            }
            cursor.execute(
                'INSERT INTO business_audit (tenant_id,actor,action,entity_id,document) '
                'VALUES (%s,%s,%s,%s,%s)',
                (ORGANIZATION, 'author', 'set_route', ENTITY, json.dumps(document)),
            )
            # Новые composite-типы тоже изолированы; рабочая public-схема теста не меняется.
            sql = migration.read_text().replace('public.', 'naming_migration.')
            cursor.execute(sql)
            cursor.execute('SELECT organization_id::text FROM organization_memberships')
            assert cursor.fetchone() == (ORGANIZATION,)
            cursor.execute('SELECT organization_id::text FROM business_audit')
            assert cursor.fetchone() == (ORGANIZATION,)
        finally:
            cursor.execute('ROLLBACK')
