"""Выдача опубликованных значений и отделение административного API."""
import asyncio
from datetime import datetime, timezone

import pytest


def terms(enabled=False, days=30):
    return {'clauses': [], 'default': {'is_enabled': enabled, 'max_days': days}}


async def current(service_client):
    response = await service_client.post('/configs/values', json={})
    assert response.status == 200
    return response.json()


async def publish_one(client, name, value):
    opened = await client.post('/admin/configs/current', json={'config_name': name})
    assert opened.status == 200
    created = await client.post('/admin/configs/drafts/create', json={
        'config_name': name, 'expected_config_version': opened.json()['version'],
        'description': 'Обновление конфига', 'value': value})
    assert created.status == 201
    draft = created.json()
    response = await client.post('/admin/configs/drafts/approve', user='reviewer', json={
        'id': draft['id'], 'expected_version': draft['version']})
    assert response.status == 200
    return response.json()


async def test_values_and_history(service_client, admin_client, pgsql):
    initial = await current(service_client)
    assert initial['revision'] == 0
    published = await publish_one(admin_client, 'SHIPMENT_TERMS_CONFIG', terms(True, 60))
    values = await current(service_client)
    assert values['revision'] == published['published_revision']
    assert values['updated_at'] > initial['updated_at']
    assert values['configs']['SHIPMENT_TERMS_CONFIG'] == terms(True, 60)
    history = await admin_client.get('/admin/configs/history')
    assert [item['revision'] for item in history.json()['items']] == [1, 0]
    assert values['updated_at'] == history.json()['items'][0]['created_at']
    with pgsql['configs'].cursor() as cursor:
        cursor.execute('SELECT created_at FROM config_revisions WHERE revision = %s',
                       (values['revision'],))
        published_at = cursor.fetchone()[0]
    actual = datetime.fromisoformat(values['updated_at'].replace('Z', '+00:00'))
    assert actual == published_at
    assert actual.utcoffset().total_seconds() == 0
    assert await current(service_client) == values


async def test_publish_container_catalog(service_client, admin_client):
    catalog = {'20DC': {'name': '20 Dry', 'iso_codes': ['22G1'], 'active': True}}
    published = await publish_one(admin_client, 'CONTAINER_CATALOG', catalog)
    values = await current(service_client)
    assert values['revision'] == published['published_revision']
    assert values['configs']['CONTAINER_CATALOG'] == catalog


@pytest.mark.parametrize('name,value', [
    ('invalid-name', {}),
    ('CONTAINER_CATALOG', {'20DC': {'name': '20 Dry', 'iso_codes': ['ISO'], 'active': True}}),
    ('SHIPMENT_TERMS_CONFIG', {'clauses': [], 'default': {'max_days': 30}}),
    ('SHIPMENT_TERMS_CONFIG', terms(True, 0)),
    ('BROKER_HTTP_CLIENT_CONFIG', {'**default**': {'timeout': 0, 'max_retries': 0}}),
    ('BROKER_HTTP_CLIENT_CONFIG', {'**default**': {'timeout': 100, 'max_retries': 0}, '/unknown': {}}),
])
async def test_invalid_draft_is_atomic(service_client, admin_client, name, value):
    before = await current(service_client)
    response = await admin_client.post('/admin/configs/drafts/create', json={
        'config_name': name, 'description': 'Проверка',
        'expected_config_version': 0, 'value': value})
    assert response.status == 400
    assert await current(service_client) == before
    assert (await admin_client.post('/admin/configs/drafts/list', json={})).json()['items'] == []


async def test_values_filter_and_unknown_native_configs(service_client):
    response = await service_client.post('/configs/values', json={
        'ids': ['SHIPMENT_TERMS_CONFIG', 'USERVER_UNKNOWN_NATIVE_CONFIG'], 'updated_since': ''})
    assert response.status == 200
    assert set(response.json()['configs']) == {'SHIPMENT_TERMS_CONFIG'}
    assert response.json()['kill_switches_disabled'] == ['USERVER_UNKNOWN_NATIVE_CONFIG']


async def test_required_http_defaults_and_inheritance(admin_client):
    await publish_one(admin_client, 'BROKER_HTTP_CLIENT_CONFIG', {
        '**default**': {'timeout': 100, 'max_retries': 1}, '/hello': {'timeout': 500}})


@pytest.mark.parametrize('path', ['/configs/publish', '/configs/rollback', '/configs/history',
                                  '/admin/configs/publish', '/admin/configs/rollback'])
async def test_no_direct_write_routes(service_client, admin_client, path):
    for client in [service_client, admin_client]:
        response = await client.post(path, json={})
        assert response.status == 404


async def test_history_is_internal(service_client):
    response = await service_client.get('/admin/configs/history')
    assert response.status == 404


async def test_native_userver_request_metadata(service_client):
    response = await service_client.post('/configs/values', json={
        'service': 'diagnostics', 'stage_name': 'local',
        'service_overrides': ['diagnostics'], 'is_prestable': True,
        'circuit': 'local',
    })
    assert response.status == 200
    assert 'SHIPMENT_TERMS_CONFIG' in response.json()['configs']


async def test_native_userver_untyped_json(service_client):
    response = await service_client.post('/configs/values', data='{"service":"diagnostics"}',
                                         headers={'Content-Type': 'application/x-www-form-urlencoded'})
    assert response.status == 200
    assert 'configs' in response.json()


async def test_initial_revision_has_persisted_publication_time(service_client, pgsql):
    responses = await asyncio.gather(*(current(service_client) for _ in range(6)))
    assert all(response == responses[0] for response in responses)
    initial = responses[0]
    assert initial['revision'] == 0
    actual = datetime.fromisoformat(initial['updated_at'].replace('Z', '+00:00'))
    assert actual > datetime(2020, 1, 1, tzinfo=timezone.utc)
    with pgsql['configs'].cursor() as cursor:
        cursor.execute('SELECT revision, created_at FROM config_revisions')
        rows = cursor.fetchall()
    assert len(rows) == 1
    assert rows[0][0] == 0
    assert rows[0][1] == actual
