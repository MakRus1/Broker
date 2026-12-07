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
    """Права, которые объявляет сервис, в формате API Organizations.

    Служебные права (scope: service) не отправляются: их проверяет middleware поставщика
    по client_id из service_accounts, ролям и назначениям они не выдаются."""
    # replaces передаётся только при переименовании: каталоги без него не меняют аннотацию.
    return [dict(code=code, name=value['name'], group=value['group'], scope=value['scope'],
                 dependencies=value['requires'],
                 **({'replaces': value['replaces']} if value['replaces'] else {}))
            for code, value in sorted(entries.items())
            if value['owner'] == service and value['scope'] != 'service']


def sync_body(service, entries):
    return dict(owner=service, permissions=service_entries(service, entries))


def register(base_url, token_url, secret, body):
    from release_catalog_api import request_json
    access = request_json(token_url, {'grant_type': 'client_credentials',
        'client_id': 'permission-publisher', 'client_secret': secret}, form=True)
    return request_json(base_url + '/api/internal/permissions/catalog/sync',
                        body, access['access_token'])


def report_incomplete_roles(service, result):
    """Печатает роли, у которых право сервиса не действует из-за невыполненной зависимости."""
    rows = (result or {}).get('incomplete_roles') or []
    if not rows:
        return
    print(f'Права {service}: у ролей не выданы зависимости, право не действует '
          f'(показано не больше 200):')
    for row in rows:
        print(f"  организация {row['organization_id']}, роль {row['role_id']}: "
              f"{row['permission']} требует {', '.join(row['missing'])}")


def sync(kubectl, body, secret, *, remove_missing):
    """Отправляет каталог одного сервиса; права других сервисов не меняются.

    remove_missing=False только добавляет права: так делают до раскатки, пока старые поды
    ещё проверяют удаляемые права. После успешной раскатки — True: отсутствующие права
    сервиса помечаются удалёнными."""
    from release_catalog_api import forward_service
    with forward_service(kubectl, 'keycloak') as keycloak, forward_service(kubectl, 'organizations') as organizations:
        return register(organizations, keycloak + '/realms/broker/protocol/openid-connect/token',
                        secret, {**body, 'remove_missing': remove_missing})
