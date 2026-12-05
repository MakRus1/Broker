"""Каталоги прав сервисов: загрузка из репозитория и синхронизация с Organizations."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / 'openapi_gen'))
from permissions import catalog
import yaml


class UniqueLoader(yaml.SafeLoader):
    pass


def unique_mapping(loader, node, deep=False):
    result = {}
    for key, value in loader.construct_pairs(node, deep=deep):
        if key in result:
            raise ValueError('Повторяющийся ключ каталога прав: ' + str(key))
        result[key] = value
    return result


UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, unique_mapping)


def load(root):
    return catalog(Path(root), UniqueLoader)


def service_entries(service, entries):
    """Права, которые объявляет сервис, в формате API Organizations."""
    return [dict(code=code, name=value['name'], group=value['group'], scope=value['scope'],
                 dependencies=value['requires'])
            for code, value in sorted(entries.items()) if value['owner'] == service]


def sync_body(service, entries):
    return dict(owner=service, permissions=service_entries(service, entries))


def register(base_url, token_url, secret, body, *, remove_missing):
    """Отправляет каталог сервиса. remove_missing=False только возвращает права из каталога:
    так работает откат, потому что старый код не проверяет права, которых в нём ещё нет."""
    from release_catalog_api import request_json
    access = request_json(token_url, {'grant_type': 'client_credentials',
        'client_id': 'permission-publisher', 'client_secret': secret}, form=True)
    return request_json(base_url + '/api/internal/permissions/catalog/sync',
                        {**body, 'remove_missing': remove_missing}, access['access_token'])


def sync(kubectl, body, secret, *, remove_missing):
    """Синхронизирует каталог одного сервиса; права других сервисов не меняются."""
    from release_catalog_api import forward_service
    with forward_service(kubectl, 'keycloak') as keycloak, forward_service(kubectl, 'organizations') as organizations:
        return register(organizations, keycloak + '/realms/broker/protocol/openid-connect/token',
                        secret, body, remove_missing=remove_missing)
