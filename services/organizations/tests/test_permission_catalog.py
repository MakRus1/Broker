"""Каталог прав сервиса: синхронизация при деплое, откат и фоновая очистка назначений."""

from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'scripts'))
from permission_catalog import load, sync_body
from conftest import ORGANIZATION

SYNC = '/api/internal/permissions/catalog/sync'
CATALOG = load(Path(__file__).resolve().parents[3])


def entry(code='example.read', dependencies=None, scope='organization'):
    return dict(code=code, name='Чтение', group='Пример', scope=scope,
                dependencies=dependencies or [])


async def sync(api, body, expected=200):
    return await api.call(SYNC, body, user='publisher',
                          roles=['organizations.register_permissions'],
                          client='permission-publisher', expected=expected)


def without(service, *codes):
    body = sync_body(service, CATALOG)
    body['permissions'] = [item for item in body['permissions'] if item['code'] not in codes]
    return body


async def access(api, permission, expected=200):
    await api.call('/api/organizations/access',
                   {'organization_id': ORGANIZATION, 'permission': permission},
                   user='org-admin', expected=expected)


async def test_sync_requires_trusted_service_client(api):
    body = dict(owner='example', permissions=[entry()])
    await api.call(SYNC, body, expected=403)
    await api.call(SYNC, body, user='viewer',
                   roles=['organizations.register_permissions'], expected=403)
    await api.call(SYNC, body, user='publisher', client='permission-publisher', expected=403)
    await sync(api, body)


async def test_removed_permission_is_denied_and_redeploy_restores_grant(api):
    owner = CATALOG['shipments.read']['owner']
    await access(api, 'shipments.write')
    await sync(api, without(owner, 'shipments.write'))
    await access(api, 'shipments.write', expected=403)
    # Остальные права сервиса и права других сервисов продолжают действовать.
    await access(api, 'shipments.read')
    await access(api, 'counterparties.write')
    await sync(api, sync_body(owner, CATALOG))
    await access(api, 'shipments.write')


async def test_sync_before_rollout_keeps_removed_permission_active(api, pgsql):
    owner = CATALOG['shipments.read']['owner']
    # До раскатки старые поды ещё проверяют удаляемое право: оно продолжает действовать.
    await sync(api, {**without(owner, 'shipments.write'), 'remove_missing': False})
    await access(api, 'shipments.write')
    await sync(api, dict(owner='example', permissions=[entry()], remove_missing=False))
    await access(api, 'shipments.write')
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT removed_at IS NULL FROM permissions WHERE code='example.read'")
        assert cursor.fetchone() == (True,)
    # После успешной раскатки право перестаёт действовать.
    await sync(api, {**without(owner, 'shipments.write'), 'remove_missing': True})
    await access(api, 'shipments.write', expected=403)


async def test_sync_does_not_touch_other_services(api, pgsql):
    await sync(api, dict(owner='example', permissions=[entry()]))
    await sync(api, dict(owner='other', permissions=[]))
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT owner, removed_at IS NULL FROM permissions WHERE code='example.read'")
        assert cursor.fetchone() == ('example', True)
    await sync(api, dict(owner='example', permissions=[]))
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT removed_at IS NOT NULL FROM permissions WHERE code='example.read'")
        assert cursor.fetchone() == (True,)


async def test_permission_moves_to_new_service(api, pgsql):
    await sync(api, dict(owner='example', permissions=[entry()]))
    await sync(api, dict(owner='successor', permissions=[entry()]))
    # Прежний владелец больше не может пометить переехавшее право удалённым.
    await sync(api, dict(owner='example', permissions=[]))
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT owner, removed_at FROM permissions WHERE code='example.read'")
        assert cursor.fetchone() == ('successor', None)


async def test_removal_mark_is_not_extended_by_repeated_sync(api, pgsql):
    await sync(api, dict(owner='example', permissions=[entry()]))
    await sync(api, dict(owner='example', permissions=[]))
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("UPDATE permissions SET removed_at = removed_at - INTERVAL '3 days' "
                       "WHERE code='example.read' RETURNING removed_at")
        removed_at = cursor.fetchone()[0]
    await sync(api, dict(owner='example', permissions=[]))
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT removed_at FROM permissions WHERE code='example.read'")
        assert cursor.fetchone()[0] == removed_at


async def test_invalid_catalog_is_rejected(api):
    for permissions in [
        [entry(), entry()],
        [entry(dependencies=['example.read'])],
        [entry('bad code')],
        [entry(dependencies=['bad dependency'])],
        [entry(dependencies=['example.write']), entry('example.write', ['example.read'])],
        [entry(), entry('example.write', ['example.read'], scope='platform')],
    ]:
        await sync(api, dict(owner='example', permissions=permissions), expected=400)


async def test_dependency_on_other_service_is_accepted(api):
    await sync(api, dict(owner='example', permissions=[entry(dependencies=['shipments.read'])]))


def expire(pgsql, code, days):
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("UPDATE permissions SET removed_at = now() - %s * INTERVAL '1 day' "
                       'WHERE code = %s', (days, code))


async def test_cleanup_keeps_grants_within_retention(api, pgsql, service_client):
    owner = CATALOG['shipments.write']['owner']
    await sync(api, without(owner, 'shipments.write'))
    expire(pgsql, 'shipments.write', 6)
    await service_client.run_periodic_task('permission-cleanup')
    await sync(api, sync_body(owner, CATALOG))
    await access(api, 'shipments.write')


async def test_cleanup_removes_expired_grants_and_records_history(api, pgsql, service_client):
    owner = CATALOG['shipments.write']['owner']
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("INSERT INTO platform_access(issuer, subject, permissions, revision) "
                       "VALUES ('issuer', 'subject', ARRAY['shipments.write', 'configs.read'], 1)")
    await sync(api, without(owner, 'shipments.write'))
    expire(pgsql, 'shipments.write', 8)
    await service_client.run_periodic_task('permission-cleanup')
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT count(*) FROM permissions WHERE code = 'shipments.write'")
        assert cursor.fetchone() == (0,)
        cursor.execute("SELECT count(*) FROM organization_roles "
                       "WHERE 'shipments.write' = ANY(permissions)")
        assert cursor.fetchone() == (0,)
        cursor.execute("SELECT permissions, revision FROM platform_access WHERE subject='subject'")
        assert cursor.fetchone() == (['configs.read'], 2)
        cursor.execute("SELECT actor FROM platform_access_audit WHERE subject='subject'")
        assert cursor.fetchone() == ('broker#permission-cleanup',)
        cursor.execute("SELECT count(*) FROM change_log WHERE action='remove_deleted_permissions'")
        assert cursor.fetchone()[0] > 0
    # Право вернулось после очистки: назначения не восстанавливаются сами.
    await sync(api, sync_body(owner, CATALOG))
    await access(api, 'shipments.write', expected=403)


@pytest.mark.config(PERMISSION_CLEANUP={'retention_days': 0})
async def test_zero_retention_disables_cleanup(api, pgsql, service_client):
    owner = CATALOG['shipments.write']['owner']
    await sync(api, without(owner, 'shipments.write'))
    expire(pgsql, 'shipments.write', 100)
    await service_client.run_periodic_task('permission-cleanup')
    await sync(api, sync_body(owner, CATALOG))
    await access(api, 'shipments.write')


async def test_permission_without_granted_dependency_is_not_effective(api, pgsql):
    await access(api, 'shipments.write')
    # Зависимость добавили или убрали из роли в обход проверки: составное право не действует.
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute(
            "UPDATE organization_roles SET permissions = array_remove(permissions, 'shipments.read')"
            ' WHERE organization_id = %s',
            (ORGANIZATION,),
        )
    await access(api, 'shipments.write', expected=403)
    await access(api, 'organizations.manage')


async def test_permission_with_removed_dependency_is_not_effective(api):
    owner = CATALOG['shipments.read']['owner']
    await access(api, 'shipments.write')
    await sync(api, without(owner, 'shipments.read'))
    await access(api, 'shipments.write', expected=403)
    await sync(api, sync_body(owner, CATALOG))
    await access(api, 'shipments.write')


async def test_platform_permission_with_removed_dependency_is_not_effective(api):
    await api.call('/api/admin/platform-access/update', {
        'subject': 'viewer', 'permissions': ['configs.read', 'configs.write'],
        'expected_revision': 0})
    await api.call('/api/platform/access', {'permission': 'configs.write'}, user='viewer')
    await sync(api, without('configs', 'configs.read'))
    result = await api.call('/api/platform/access', {'permission': 'authenticated'}, user='viewer')
    assert result['permissions'] == []
    await api.call('/api/platform/access', {'permission': 'configs.write'}, user='viewer',
                   expected=403)


def renamed(owner, old, new, **extra):
    body = without(owner, old)
    source = next(item for item in sync_body(owner, CATALOG)['permissions'] if item['code'] == old)
    body['permissions'].append({**source, 'code': new, 'replaces': [old], **extra})
    return body


async def test_renamed_permission_is_granted_once_to_roles_with_old_code(api, pgsql):
    owner = CATALOG['shipments.write']['owner']
    body = renamed(owner, 'shipments.write', 'shipments.update')
    # До раскатки действуют оба кода: старые поды проверяют прежний, новые — новый.
    await sync(api, {**body, 'remove_missing': False})
    await access(api, 'shipments.write')
    await access(api, 'shipments.update')
    await sync(api, {**body, 'remove_missing': True})
    await access(api, 'shipments.write', expected=403)
    await access(api, 'shipments.update')
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute("SELECT count(*) > 0 FROM change_log WHERE action='replace_permissions'")
        assert cursor.fetchone() == (True,)
        # Администратор снял новое право; повторный деплой его не возвращает.
        cursor.execute(
            "UPDATE organization_roles SET permissions = array_remove(permissions, 'shipments.update')"
        )
    await sync(api, body)
    await access(api, 'shipments.update', expected=403)


async def test_renamed_permission_keeps_scope(api):
    owner = CATALOG['shipments.write']['owner']
    body = renamed(owner, 'shipments.write', 'shipments.update', scope='platform', dependencies=[])
    await sync(api, body, expected=400)


async def test_sync_reports_roles_with_missing_dependencies(api, pgsql):
    owner = CATALOG['shipments.write']['owner']
    result = await sync(api, sync_body(owner, CATALOG))
    assert result['incomplete_roles'] == []
    with pgsql['organizations'].cursor() as cursor:
        cursor.execute(
            "UPDATE organization_roles SET permissions = array_remove(permissions, 'shipments.read')"
            " WHERE organization_id = %s AND id = 'administrator'",
            (ORGANIZATION,),
        )
    result = await sync(api, sync_body(owner, CATALOG))
    assert {
        'organization_id': ORGANIZATION, 'role_id': 'administrator',
        'permission': 'shipments.write', 'missing': ['shipments.read'],
    } in result['incomplete_roles']
