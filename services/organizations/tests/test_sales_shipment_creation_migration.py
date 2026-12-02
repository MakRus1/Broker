from conftest import ORGANIZATION


async def test_sales_shipment_creation_upgrade_preserves_existing_roles(pgsql, service_source_dir):
    migration = (service_source_dir / 'postgresql/schemas/db_1'
                 / 'V0021__grant_sales_shipment_creation.sql').read_text()
    roles = {
        'sales-creator': ['sales.read', 'sales.write', 'shipments.read', 'shipments.create'],
        'sales-editor': ['sales.read', 'sales.write'],
        'shipment-creator': ['shipments.read', 'shipments.create'],
    }
    with pgsql['db_1'].cursor() as cursor:
        for identifier, permissions in roles.items():
            cursor.execute("""
                INSERT INTO organization_roles
                    (organization_id, id, name, description, permissions)
                VALUES (%s, %s, %s, '', %s)
            """, (ORGANIZATION, identifier, identifier, permissions))
        cursor.execute(migration)
        query = """
            SELECT id, permissions, revision FROM organization_roles
            WHERE organization_id = %s AND id = ANY(%s) ORDER BY id
        """
        cursor.execute(query, (ORGANIZATION, list(roles)))
        upgraded = cursor.fetchall()
        assert {identifier: (set(permissions), revision)
                for identifier, permissions, revision in upgraded} == {
            'sales-creator': (set(roles['sales-creator']) | {'sales.create_shipment'}, 2),
            'sales-editor': (set(roles['sales-editor']), 1),
            'shipment-creator': (set(roles['shipment-creator']), 1),
        }
        cursor.execute(migration)
        cursor.execute(query, (ORGANIZATION, list(roles)))
        assert cursor.fetchall() == upgraded
