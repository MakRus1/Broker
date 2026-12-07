"""Декларативное подключение инфраструктуры без перезаписи ручного кода."""
from pathlib import Path
from auth import api_permissions, policy as auth_policy
from service_accounts import policy as service_accounts_policy, load as load_service_accounts, trusted_clients
from permissions import catalog as permission_catalog
import json
import re
import yaml
from model import identifier
from dataclasses import dataclass
from render import format_cpp
from clients import client_specs
from configs import selected
from dashboards import render as render_dashboard
from http_logging import policy as logging_policy
from deployment import validate as validate_deployment

ROOT = Path(__file__).resolve().parents[2]


def replace_block(text, tag, body, prefix='//'):
    begin, end = f'{prefix} SERVICE_{tag}_BEGIN', f'{prefix} SERVICE_{tag}_END'
    if text.count(begin) != 1 or text.count(end) != 1 or text.index(begin) > text.index(end):
        raise ValueError(f'Ожидается одна пара маркеров {begin} / {end}')
    return re.sub(r'(?m)^ *' + re.escape(begin) + r'.*?^ *' + re.escape(end),
                  lambda _: begin + '\n' + body.rstrip() + '\n' + end, text, flags=re.S)


@dataclass
class Manifest:
    service: Path
    name: str
    spec: dict
    libraries: list
    pg: bool
    grpc: bool
    pg_component: str
    clients: list
    config_enabled: bool
    auth: dict
    outbox: bool
    enabled: dict


def analyze(service, loader):
    """Проверить service.yaml и вернуть включенные возможности; None без манифеста."""
    manifest = service / 'service.yaml'
    if not manifest.exists():
        return None
    spec = yaml.load(manifest.read_text(), Loader=loader)
    if not isinstance(spec, dict) or set(spec) - {'version', 'postgresql', 'grpc', 'libraries', 'clients', 'configs', 'dashboard', 'http_logging', 'deployment', 'auth', 'service_accounts'} or type(spec.get('version')) is not int or spec['version'] != 1:
        raise ValueError('service.yaml: ожидается version: 1 и секции postgresql/grpc/libraries/clients/configs/dashboard/http_logging/deployment/auth/service_accounts/audit')
    service_accounts_policy(spec)
    if service.parent.name == 'services':
        load_service_accounts(service.parent.parent, loader)
    auth = auth_policy(spec, api_permissions(service, loader) if spec.get('auth') else None)
    logging_policy(spec)
    validate_deployment(spec.get('deployment', {}))
    libraries = spec.get('libraries', ['common'])
    if not isinstance(libraries, list) or any(not isinstance(lib, str) or not re.fullmatch(r'[a-z][a-z0-9_]*', lib) for lib in libraries) or len(set(libraries)) != len(libraries):
        raise ValueError('service.yaml: libraries — список уникальных имен каталогов libs/<name>')
    if 'common' not in libraries:
        raise ValueError('service.yaml: библиотека common обязательна для телеметрии и инфраструктуры сервиса')
    for lib in libraries:
        if not (ROOT / 'libs' / lib / 'CMakeLists.txt').is_file():
            raise ValueError(f'service.yaml: неизвестная библиотека {lib}')
    enabled = {}
    for key in ('postgresql', 'grpc'):
        section = spec.get(key, {'enabled': False})
        allowed = {'enabled', 'cluster'} if key == 'postgresql' else {'enabled'}
        if not isinstance(section, dict) or set(section) - allowed or type(section.get('enabled')) is not bool:
            raise ValueError(f'service.yaml: {key} требует enabled: true/false; cluster допустим только для postgresql')
        enabled[key] = section['enabled']
    cluster = spec.get('postgresql', {}).get('cluster', 'main')
    if not isinstance(cluster, str) or not re.fullmatch(r'[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*', cluster):
        raise ValueError('service.yaml: postgresql.cluster — имя из строчных букв, цифр, разделителей - или _')
    name = "broker" if service.resolve() == (ROOT / "scripts/templates/service").resolve() else service.name
    identifier(name)
    clients = client_specs(service, loader)
    _, _, config_entries = selected(service, loader)
    config_enabled = bool(config_entries)
    if spec.get('configs') and 'configs' not in libraries:
        raise ValueError('service.yaml: explicit configs require libraries: [common, configs]')
    if config_enabled and 'configs' not in libraries:
        libraries = [*libraries, 'configs']
    if auth and 'auth' not in libraries:
        libraries = [*libraries, 'auth']
    pg, grpc = enabled['postgresql'], enabled['grpc']
    outbox = 'outbox' in libraries
    if outbox and not pg:
        raise ValueError('service.yaml: библиотека outbox требует postgresql.enabled: true')
    if 'audit' in libraries and not pg:
        raise ValueError('service.yaml: библиотека audit требует postgresql.enabled: true')
    # Сервисный дашборд собирается локальным окружением и деплоем; здесь только проверка.
    render_dashboard(name, spec)
    return Manifest(service, name, spec, libraries, pg, grpc, 'postgres-' + cluster, clients,
                    config_enabled, auth, outbox, enabled)


def prepare(service, loader, m=None):
    """Вернуть ожидаемые отслеживаемые файлы; проверка и сборка ничего не записывают."""
    m = m or analyze(service, loader)
    if m is None:
        return {}
    state_path = service / '.service-features.json'
    if state_path.exists():
        previous = json.loads(state_path.read_text())
        if not isinstance(previous, dict) or set(previous) != {'postgresql', 'grpc'} or any(type(value) is not bool for value in previous.values()):
            raise ValueError('Поврежден .service-features.json: ожидаются признаки postgresql/grpc')
        for key, value in previous.items():
            if value and not m.enabled[key]:
                raise ValueError(f'Отключение {key} требует ручного удаления использующего его кода; автоматическое удаление запрещено')
    files = {}
    # Каталог миграций называется именем базы, а база — именем сервиса.
    directory = service / 'postgresql/schemas' / m.name
    for library, table in (('outbox', 'outbox'), ('audit', 'change_log')):
        created = re.compile(rf'CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?{table} \(')
        if library in m.libraries and not any(created.search(path.read_text()) for path in directory.glob('V*.sql')):
            versions = [int(path.name[1:5]) for path in directory.glob('V[0-9][0-9][0-9][0-9]__*.sql')]
            version = max(versions, default=0) + 1
            files[directory / f'V{version:04d}__create_{table}.sql'] = (ROOT / f'libs/{library}/postgresql/schema.sql').read_text()
    if m.pg:
        for directory in (f'postgresql/schemas/{m.name}', 'postgresql/queries'):
            if not any((service / directory).glob('*.sql')):
                files[service / directory / '.gitkeep'] = ''
    if m.grpc and not any((service / 'proto').rglob('*.proto')):
        files[service / 'proto/.gitkeep'] = ''
    plugins = ['pytest_userver.plugins.core']
    tests = 'import pytest\n'
    if m.pg:
        plugins.append('pytest_userver.plugins.postgresql')
        tests += f'''from testsuite.databases.pgsql import discover
@pytest.fixture(scope='session')
def initial_data_path(service_source_dir):
    return [service_source_dir / 'postgresql/data']
@pytest.fixture(scope='session')
def pgsql_local(service_source_dir, pgsql_local_create):
    databases = discover.find_schemas(None, [service_source_dir / 'postgresql/schemas'])
    return pgsql_local_create(list(databases.values()))
'''
    if m.grpc:
        plugins.append('pytest_userver.plugins.grpc')
    tests += f'pytest_plugins = {plugins!r}\n'
    conftest = service / 'tests/conftest.py'
    files[conftest] = replace_block(conftest.read_text(), 'TESTS', tests, '#')
    for path in (service / 'configs').glob('config_vars*.yaml'):
        values = yaml.load(path.read_text(), Loader=loader)
        additions = {}
        if m.auth:
            for key, value in {
                'auth-issuer': 'http://localhost:18888/realms/broker',
                'auth-jwks-url': 'http://localhost:18888/realms/broker/protocol/openid-connect/certs',
                'auth-allow-http': True,
            }.items():
                if key not in values:
                    additions[key] = value
        if m.config_enabled:
            for key, value in {'config-updates-enabled': False, 'config-server-url': 'http://localhost:8090', 'config-cache-path': '', 'config-wait-for-snapshot': False}.items():
                if key not in values:
                    additions[key] = value
        for alias, _ in m.clients:
            key = f'client-{alias}-base-url'
            if key not in values:
                additions[key] = 'http://localhost:8080'
        if m.pg and 'pg-connection' not in values:
            additions['pg-connection'] = f'postgresql://testsuite:testsuite@127.0.0.1:15433/{m.name}'
        if m.grpc and 'grpc-server-port' not in values:
            additions['grpc-server-port'] = 8081
        if additions:
            files[path] = path.read_text().rstrip() + '\n' + yaml.safe_dump(additions, sort_keys=False)
    files[state_path] = json.dumps(m.enabled, indent=2) + '\n'
    return files


def build_outputs(service, loader, m=None):
    """Регистрация компонентов и зависимости из service.yaml; создаются только при сборке."""
    m = m or analyze(service, loader)
    if m is None:
        return {}
    name, pg, grpc, clients = m.name, m.pg, m.grpc, m.clients
    config_includes = '#include <platform/configs/components.hpp>\n#include <configs/keys.hpp>\n#include <platform/configs/runtime.hpp>\n#include <userver/dynamic_config/storage/component.hpp>\n#include <userver/dynamic_config/updater/component_list.hpp>\n' if m.config_enabled else ''
    client_includes = ''.join(f'#include <clients/{alias}/client.hpp>\n' for alias, _ in clients)
    includes = ('#include <platform/auth/component.hpp>\n#include <userver/clients/http/component.hpp>\n' if m.auth else '') + config_includes + client_includes
    includes += '#include <platform/outbox/component.hpp>\n' if m.outbox else ''
    includes += '#include <userver/storages/postgres/component.hpp>\n' if pg else ''
    includes += '#include <platform/grpc_telemetry.hpp>\n#include <userver/ugrpc/server/component_list.hpp>\n' if grpc else ''
    registration = ''
    if m.auth:
        registration += '    component_list.Append<platform::auth::Component>();\n    component_list.Append<userver::components::HttpClient>("auth-http-client");\n'
    if m.config_enabled:
        registration += '    component_list.AppendComponentList(userver::dynamic_config::updater::ComponentList());\n    component_list.Append<platform::configs::DeliverySink<::configs::DeliveryContract>>();\n    component_list.Append<platform::configs::ConfigStartup<::configs::DeliveryContract>>();\n'
    registration += ''.join(f'    component_list.Append<{name}::clients::{alias}::Component>();\n' for alias, _ in clients)
    if pg:
        registration += f'    component_list.Append<userver::components::Postgres>("{m.pg_component}");\n'
    if m.outbox:
        registration += '    component_list.Append<platform::outbox::Component>();\n'
    if grpc:
        registration += '    component_list.AppendComponentList(userver::ugrpc::server::MinimalComponentList()).Append<platform::GrpcTelemetryFactory>();\n'
    components = ('#pragma once\n\n#include <userver/components/component_list.hpp>\n' + includes
                  + f'\nnamespace {name}::manifest {{\n\n'
                  + '// Компоненты из service.yaml.\ninline void AppendComponents(userver::components::ComponentList& component_list) {\n'
                  + registration + '}\n\n}\n')
    deps_includes = config_includes + client_includes + ('#include <userver/storages/postgres/cluster.hpp>\n#include <userver/storages/postgres/component.hpp>\n' if pg else '')
    fields = ('    platform::configs::Source configs;\n' if m.config_enabled else '') + ''.join(f'    clients::{alias}::Client {alias};\n' for alias, _ in clients) + ('    userver::storages::postgres::ClusterPtr pg_cluster;\n' if pg else '')
    init = (['platform::configs::Source{component_context.FindComponent<userver::components::DynamicConfig>().GetSource()}'] if m.config_enabled else []) + [f'component_context.FindComponent<clients::{alias}::Component>().GetClient()' for alias, _ in clients] + ([f'component_context.FindComponent<userver::components::Postgres>("{m.pg_component}").GetCluster()'] if pg else [])
    deps = ('#pragma once\n\n#include <utility>\n\n#include <userver/components/component_context.hpp>\n' + deps_includes
            + f'\nnamespace {name}::manifest {{\n\n'
            + '// Зависимости из service.yaml поверх ручных Components сервиса.\n'
            + 'template <typename Components>\nstruct Deps : Components {\n' + fields + '};\n\n'
            + 'template <typename Components>\nDeps<Components> Resolve([[maybe_unused]] const userver::components::ComponentContext& component_context, Components components) {\n'
            + '    return Deps<Components>{std::move(components),' + ''.join(f'\n        {item},' for item in init) + '\n    };\n}\n\n}\n')
    return {'include/manifest/components.hpp': format_cpp(components), 'include/manifest/deps.hpp': format_cpp(deps)}


def cmake(service, loader, m=None):
    """Фрагмент CMake: библиотеки, SQL и protobuf; подключается при конфигурации."""
    m = m or analyze(service, loader)
    if m is None:
        return ''
    targets = ' '.join('broker_' + lib for lib in m.libraries)
    text = 'foreach(service_library IN ITEMS ' + targets + ')\n'
    text += '    if(NOT TARGET ${service_library})\n        message(FATAL_ERROR "Не найден target библиотеки: ${service_library}")\n    endif()\nendforeach()\n'
    text += 'target_link_libraries(${PROJECT_NAME}_objs PUBLIC ' + targets + ')\n'
    if m.pg:
        text += '''target_link_libraries(${PROJECT_NAME}_objs PUBLIC userver::postgresql)
file(GLOB_RECURSE service_sql CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/postgresql/queries/*.sql")
if(service_sql)
userver_add_sql_library(${PROJECT_NAME}_sql
    NAMESPACE ${PROJECT_NAME}
    SOURCE_DIR postgresql/queries
    OUTPUT_DIR ${CMAKE_CURRENT_BINARY_DIR}/generated_sql
    SQL_FILES *.sql)
target_link_libraries(${PROJECT_NAME}_objs PUBLIC ${PROJECT_NAME}_sql)
endif()
'''
    if m.grpc:
        text += '''target_link_libraries(${PROJECT_NAME}_objs PUBLIC userver::grpc)
file(GLOB_RECURSE service_protos CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/proto/*.proto")
if(service_protos)
userver_add_grpc_library(${PROJECT_NAME}_proto PROTOS ${service_protos})
target_link_libraries(${PROJECT_NAME}_objs PUBLIC ${PROJECT_NAME}_proto)
endif()
'''
    return text


def components(service, loader, manual, m=None):
    """Компоненты static_config из service.yaml; manual — ручная часть конфигурации."""
    m = m or analyze(service, loader)
    if m is None:
        return {}
    result = {f'client-{alias}': {'base-url': f'$client-{alias}-base-url'} for alias, _ in m.clients}
    if m.config_enabled:
        result['platform-config-delivery'] = {'load-enabled': '$config-updates-enabled'}
        result['platform-config-startup'] = {'load-enabled': '$config-wait-for-snapshot'}
    if m.outbox:
        result['platform-outbox'] = {'postgres-component': m.pg_component}
    if m.pg:
        result[m.pg_component] = {'dbconnection': '$pg-connection', 'dbconnection#env': 'DB_CONNECTION', 'blocking_task_processor': 'fs-task-processor', 'dns_resolver': 'async', 'sync-start': True, 'connlimit_mode': 'manual'}
    if m.grpc:
        result.update({'platform-grpc-telemetry': {}, 'grpc-server-middlewares-pipeline': {'middlewares': {'platform-grpc-telemetry': {'enabled': True}}}, 'grpc-server-logging': {'msg-log-level': 'none'}, 'grpc-server': {'port': '$grpc-server-port', 'completion-queue-count': 3}})
    if m.auth:
        auth = m.auth
        if manual.get('server', {}).get('middleware-pipeline-builder') != 'platform-http-pipeline':
            raise ValueError('service.yaml: auth требует server.middleware-pipeline-builder: platform-http-pipeline')
        extras = (manual.get('platform-http-pipeline') or {}).get('extra-middlewares', [])
        if not isinstance(extras, list) or any(not isinstance(item, str) for item in extras):
            raise ValueError('platform-http-pipeline.extra-middlewares должен быть списком')
        result['platform-http-pipeline'] = {'extra-middlewares': [item for item in extras if item != 'platform-auth'] + ['platform-auth']}
        handler_permissions = api_permissions(service, loader)
        result['platform-auth'] = {
            'issuer': '$auth-issuer', 'audience': auth['audience'],
            'roles-client': auth['roles-client'], 'jwks-url': '$auth-jwks-url',
            'protected-prefix': auth['protected-prefix'], 'allow-http': '$auth-allow-http',
            'permissions': handler_permissions,
        }
        # Служебное право ручки принимается только от клиентов, которые запрашивают его
        # в service_accounts своего сервиса.
        rights = permission_catalog(ROOT, loader)
        service_codes = sorted({code for code in handler_permissions.values()
                                if rights.get(code, {}).get('scope') == 'service'})
        if service_codes:
            clients = trusted_clients(ROOT, service_codes, loader)
            if missing := [code for code, names in clients.items() if not names]:
                raise ValueError('Служебное право ручки не запрашивает ни один service_accounts: '
                                 + ', '.join(missing))
            result['platform-auth']['service-clients'] = clients
        if auth.get('platform-access'):
            result['platform-auth']['platform-url'] = '$platform-access-url'
        if auth.get('organization-access'):
            result['platform-auth']['organization-url'] = '$organization-access-url'
        result['auth-http-client'] = {'wait-for-dynamic-configs': False}
    if m.config_enabled:
        result['dynamic-config'] = {'updates-enabled': '$config-updates-enabled', 'fs-cache-path': '$config-cache-path', 'fs-task-processor': 'fs-task-processor'}
        result['dynamic-config-client'] = {'load-enabled': '$config-updates-enabled', 'config-url': '$config-server-url', 'http-client': 'dynamic-config-http-client', 'service-name': m.name, 'get-configs-overrides-for-service': False, 'http-timeout': '1s', 'http-retries': 1}
        result['dynamic-config-client-updater'] = {'load-enabled': '$config-updates-enabled', 'config-settings': False, 'first-update-fail-ok': True, 'updates-sink': 'platform-config-delivery', 'update-types': 'only-full', 'deduplicate-update-types': 'none', 'update-interval': '1s'}
    return result
