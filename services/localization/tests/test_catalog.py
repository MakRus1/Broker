import json

import pytest

from conftest import ORGANIZATION, OTHER_ORGANIZATION

PATH = '/api/v1/localization/catalog'


async def test_empty_catalog_and_access(api, service_client):
    body = {'organization_id': ORGANIZATION, 'locale': 'ru'}
    assert await api.post(PATH, body) == {'messages': []}
    await api.post(PATH, body, user='other', expected=403)
    await api.post(PATH, body, user='outsider', expected=403)
    response = await service_client.post(PATH, json=body)
    assert response.status == 401
    await api.post(PATH, body | {'locale': 'de'}, expected=400)


async def test_organization_overrides_and_locale(api, pgsql):
    with pgsql['localization'].cursor() as cursor:
        cursor.execute(
            "INSERT INTO localization_catalogs (locale, messages, revision) VALUES ('ru', %s::JSONB, 1)",
            (json.dumps({'nav.shipments': 'Поставки', 'action.refresh': 'Обновить'}),),
        )
        cursor.execute(
            "INSERT INTO organization_localization_catalogs "
            "(organization_id, locale, messages, revision) VALUES (%s, 'ru', %s::JSONB, 1)",
            (ORGANIZATION, json.dumps({'nav.shipments': 'Букинги'})),
        )
    body = {'organization_id': ORGANIZATION, 'locale': 'ru'}
    result = await api.post(PATH, body)
    assert {item['key']: item['value'] for item in result['messages']} == {
        'nav.shipments': 'Букинги', 'action.refresh': 'Обновить',
    }
    result = await api.post(
        PATH, body | {'organization_id': OTHER_ORGANIZATION}, user='other'
    )
    assert {item['key']: item['value'] for item in result['messages']}['nav.shipments'] == 'Поставки'
    assert await api.post(PATH, body | {'locale': 'en'}) == {'messages': []}


async def test_public_catalog_excludes_organization_and_private_keys(service_client, pgsql):
    with pgsql['localization'].cursor() as cursor:
        cursor.execute(
            "INSERT INTO localization_catalogs (locale, messages, revision) VALUES ('ru', %s::JSONB, 1)",
            (json.dumps({'login.title': 'Общий вход', 'keycloak.doLogIn': 'Войти',
                         'nav.shipments': 'Поставки'}),),
        )
        cursor.execute(
            "INSERT INTO organization_localization_catalogs "
            "(organization_id, locale, messages, revision) VALUES (%s, 'ru', %s::JSONB, 1)",
            (ORGANIZATION, json.dumps({'login.title': 'Вход организации'})),
        )
    response = await service_client.get('/localization/catalog?locale=ru')
    assert response.status == 200
    assert {item['key']: item['value'] for item in response.json()['messages']} == {
        'login.title': 'Общий вход', 'keycloak.doLogIn': 'Войти',
    }
    assert (await service_client.get('/localization/catalog?locale=en')).json() == {'messages': []}
    assert (await service_client.get('/localization/catalog?locale=de')).status == 400


@pytest.mark.parametrize('failure,expected', [(403, 403), (404, 403), (500, 503), ('invalid_json', 503)])
async def test_catalog_requires_successful_membership_check(api, mockserver, failure, expected):
    @mockserver.handler('/api/organizations/membership/get')
    def unavailable(request):
        assert request.json == {'organization_id': ORGANIZATION}
        if failure == 'invalid_json':
            return mockserver.make_response(response='invalid membership response', status=200)
        return mockserver.make_response(status=failure, json={'error': 'test', 'message': 'test'})

    error = await api.post(PATH, {'organization_id': ORGANIZATION, 'locale': 'ru'}, expected=expected)
    assert error['error'] == ('organization_access_denied' if expected == 403 else 'dependency_unavailable')
