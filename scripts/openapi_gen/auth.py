"""Контракт Bearer-авторизации сервиса; инфраструктура генерируется из service.yaml.

Право ручки задается в ее OpenAPI-описании: x-permission. Таблица путь → право для
middleware собирается отсюда же."""

import re
from pathlib import Path

import yaml

METHODS = {'get', 'post', 'put', 'patch', 'delete', 'head', 'options'}
CODE = r'[A-Za-z0-9][A-Za-z0-9_.:-]*'


def api_permissions(service, loader=yaml.SafeLoader):
    """Права ручек из x-permission в docs/api сервиса."""
    result = {}
    api = Path(service) / 'docs/api'
    for path in sorted(api.rglob('*.yaml')) if api.is_dir() else []:
        spec = yaml.load(path.read_text(), Loader=loader) or {}
        for url, item in (spec.get('paths') or {}).items():
            for method, op in item.items():
                if method not in METHODS or not isinstance(op, dict) or 'x-permission' not in op:
                    continue
                permission = op['x-permission']
                if not isinstance(permission, str) or not re.fullmatch(CODE, permission):
                    raise ValueError(f'{path}: неверное x-permission для {url}')
                if url in result:
                    raise ValueError(f'{path}: x-permission для {url} задано дважды')
                result[url] = permission
    return dict(sorted(result.items()))


def policy(spec, permissions=None):
    section = spec.get('auth')
    if section is None:
        if 'auth' in spec:
            raise ValueError('service.yaml: auth должен быть объектом')
        return None
    required = {'audience', 'roles-client', 'protected-prefix'}
    if isinstance(section, dict) and 'permissions' in section:
        raise ValueError('service.yaml: auth.permissions больше не используется; '
                         'укажите право в описании ручки: x-permission')
    if not isinstance(section, dict) or (set(section) - {'organization-access', 'platform-access', 'service-clients'}) != required:
        raise ValueError(
            'service.yaml: auth требует audience, roles-client, protected-prefix'
        )
    if 'organization-access' in section and type(section['organization-access']) is not bool:
        raise ValueError('auth.organization-access должен быть boolean')
    if 'platform-access' in section and type(section['platform-access']) is not bool:
        raise ValueError('auth.platform-access должен быть boolean')
    if section.get('platform-access') and section.get('organization-access'):
        raise ValueError('Выберите platform-access или organization-access')
    for key in ('audience', 'roles-client'):
        if not isinstance(section[key], str) or not re.fullmatch(
            r'[A-Za-z0-9][A-Za-z0-9_.:-]*', section[key]
        ):
            raise ValueError(f'service.yaml: auth.{key} — непустое имя клиента')
    prefix = section['protected-prefix']
    if (
        not isinstance(prefix, str)
        or prefix == '/'
        or not prefix.startswith('/')
        or not prefix.endswith('/')
        or any(c in prefix for c in '{}*?#')
    ):
        raise ValueError('service.yaml: auth.protected-prefix — не корневой абсолютный префикс с завершающим /')
    for path in (permissions or {}):
        if not path.startswith(prefix):
            raise ValueError(f'{path}: x-permission задано для ручки вне auth.protected-prefix')
    clients = section.get('service-clients', {})
    if not isinstance(clients, dict):
        raise ValueError('auth.service-clients: ожидается таблица разрешение: доверенные OAuth клиенты')
    for permission, value in clients.items():
        names = [value] if isinstance(value, str) else value
        if (permissions is not None and permission not in permissions.values()) or (not isinstance(names, list) or not names
            or any(not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.:-]*', name) for name in names)
            or len(set(names)) != len(names)):
            raise ValueError('auth.service-clients: неверный список доверенных OAuth клиентов')
    return section


def validate(spec, operations):
    permissions = {op.path: op.permission for op in operations if op.permission is not None}
    section = policy(spec, permissions)
    bearer = {op.path for op in operations if op.authenticated and op.cookie_name is None}
    if section is None:
        if bearer:
            raise ValueError(
                'service.yaml: Bearer-ручки требуют секцию auth: ' + ', '.join(sorted(bearer))
            )
        if permissions:
            raise ValueError('x-permission без секции auth: ' + ', '.join(sorted(permissions)))
        return
    if missing := bearer - permissions.keys():
        raise ValueError('Bearer-ручки без x-permission: ' + ', '.join(sorted(missing)))
    if extra := permissions.keys() - bearer:
        raise ValueError('x-permission у ручек без Bearer security: ' + ', '.join(sorted(extra)))
    for op in operations:
        if op.path.startswith(section['protected-prefix']) and op.path not in bearer:
            raise ValueError(
                f'{op.path}: внутри auth.protected-prefix требуется Bearer security в OpenAPI'
            )
