# SERVICE_TESTS_BEGIN
import pytest
from testsuite.databases.pgsql import discover
@pytest.fixture(scope='session')
def initial_data_path(service_source_dir):
    return [service_source_dir / 'postgresql/data']
@pytest.fixture(scope='session')
def pgsql_local(service_source_dir, pgsql_local_create):
    databases = discover.find_schemas(None, [service_source_dir / 'postgresql/schemas'])
    return pgsql_local_create(list(databases.values()))
pytest_plugins = ['pytest_userver.plugins.core', 'pytest_userver.plugins.postgresql']
# SERVICE_TESTS_END


import base64
import hashlib
import json
import uuid

from tests.support.auth_tokens import ISSUER, SigningKey

ORGANIZATION = '11111111-1111-4111-8111-111111111111'
OTHER_ORGANIZATION = '22222222-2222-4222-8222-222222222222'
USERS = {'author': ORGANIZATION, 'other': OTHER_ORGANIZATION}
USERVER_CONFIG_HOOKS = ['configure_auth']

# Все права пользователя логиста; тесты прав передают свой список явно.
ROLES = [
    'counterparties.read',
    'organizations.read_employees',
    'shipments.read',
    'shipments.write',
    'shipments.create',
    'shipments.create_transportations',
    'transportations.read',
    'transportations.write',
    'transport_locations.read',
]


@pytest.fixture(scope='session')
async def service_http_ping_url(monitor_baseurl):
    # Готовность проверяется на внутреннем listener до первого запроса testsuite.
    return monitor_baseurl.rstrip('/') + '/ping'


@pytest.fixture(scope='session')
def auth_key(tmp_path_factory):
    return SigningKey(tmp_path_factory.mktemp('jwt') / 'key.pem', 'logistics')


@pytest.fixture(scope='session')
def configure_auth(mockserver_info):
    def patch(config, config_vars):
        component = config['components_manager']['components']['platform-auth']
        component['issuer'] = ISSUER
        component['jwks-url'] = mockserver_info.url('/auth/jwks')
        component['allow-http'] = True
        component['organization-url'] = mockserver_info.url('/organizations/access')
        for client in ('organizations', 'counterparties', 'transport_locations', 'notifications'):
            config_vars[f'client-{client}-base-url'] = mockserver_info.base_url

    return patch


@pytest.fixture(scope='session')
def configure_dispatcher(mockserver_info):
    """Включает отправку событий outbox; подключается хуком в тестах уведомлений."""

    def patch(config, config_vars):
        components = config['components_manager']['components']
        components['notification-dispatcher']['load-enabled'] = True
        components['service-token-provider'].update(
            {
                'load-enabled': True,
                'endpoint': mockserver_info.url('/service-token'),
                'client-id': 'testsuite-dispatcher',
                'client-secret': 'testsuite-only-secret',
                'allow-http': True,
            }
        )

    return patch


@pytest.fixture(name='userver_config_testsuite', scope='session')
def _config_updates(userver_config_testsuite):
    def patch(config, config_vars):
        userver_config_testsuite(config, config_vars)
        config_vars['config-updates-enabled'] = True

    return patch


@pytest.fixture
def api(service_client, auth_key):
    class Client:
        async def post(self, path, body, *, user='author', roles=None, expected=200):
            roles = ROLES if roles is None else roles
            token = auth_key.token(
                user,
                roles=roles,
                claims={
                    'aud': 'broker-logistics',
                    'resource_access': {'broker-logistics': {'roles': roles}},
                },
            )
            response = await service_client.post(
                path, json=body, headers={'Authorization': 'Bearer ' + token}
            )
            expected = expected if isinstance(expected, tuple) else (expected,)
            assert response.status in expected, response.text
            # Необработанная ошибка userver отдаёт тело не в JSON.
            if not response.headers.get('Content-Type', '').startswith('application/json'):
                return response.text
            return response.json()

    return Client()


def insert_shipment(cursor, organization, shipment_id=None):
    """Поставка напрямую в БД: для реестров, где важны строки, а не сценарий создания."""
    shipment_id = shipment_id or str(uuid.uuid4())
    cursor.execute(
        'INSERT INTO shipments (organization_id, id, number, customer_id) VALUES (%s, %s, %s, %s)',
        (organization, shipment_id, shipment_id, str(uuid.uuid4())),
    )
    return shipment_id


def insert_execution(cursor, organization, transportation_id, segment_id, data):
    """Исполнение участка напрямую в БД: участок поставки и перевозка уже есть."""
    cursor.execute(
        'INSERT INTO route_segment_executions '
        '(organization_id, shipment_id, transportation_id, segment_id, type, data) '
        'SELECT segment.organization_id, segment.shipment_id, transportation.id, segment.id, '
        'segment.type, %s::jsonb '
        'FROM transportations AS transportation '
        'JOIN route_segments AS segment ON segment.organization_id = transportation.organization_id '
        'AND segment.shipment_id = transportation.shipment_id AND segment.id = %s '
        'WHERE transportation.organization_id = %s AND transportation.id = %s',
        (json.dumps(data), segment_id, organization, transportation_id),
    )
    assert cursor.rowcount == 1


def shipment_segment(segment):
    """Участок поставки из участка перевозки: тип и общие данные, без данных перевозки."""
    result = {'id': segment['id'], 'type': segment.get('mode', segment.get('type'))}
    result.update({key: segment[key] for key in ('sea', 'air', 'plan') if key in segment})
    return result


@pytest.fixture
def shipments(api):
    """Поставки, позиции и перевозки по позициям через публичный API сервиса."""

    class Shipments:
        async def create(self, route=(), user='author', **fields):
            body = {
                'customer_id': str(uuid.uuid4()),
                'idempotency_key': str(uuid.uuid4()),
                'route_segments': [shipment_segment(segment) for segment in route],
                **fields,
            }
            response = await api.post('/api/v1/shipments/create', body, user=user, expected=201)
            return response['shipment']

        async def set_route(self, shipment_id, route, expected=200, **terms):
            current = await api.post('/api/v1/shipments/get', {'shipment_id': shipment_id})
            body = {
                'shipment_id': shipment_id,
                'expected_revision': current['shipment']['revision'],
                'route_segments': [shipment_segment(segment) for segment in route],
                **terms,
            }
            response = await api.post('/api/v1/shipments/update', body, expected=expected)
            return response['shipment'] if expected == 200 else response

        async def save_segment(self, transportation_id, segment_id, expected=200, **data):
            """Данные перевозки по участку поставки поверх её текущей редакции."""
            current = await api.post(
                '/api/v1/transportations/get', {'transportation_id': transportation_id}
            )
            body = {
                'transportation_id': transportation_id,
                'route_segment_id': segment_id,
                'expected_revision': current['transportation']['revision'],
                **data,
            }
            response = await api.post('/api/v1/transportation-routes/save', body, expected=expected)
            return response['transportation'] if expected == 200 else response

        async def add_item(self, shipment, quantity=5, container='40HC', ownership='COC'):
            current = await api.post('/api/v1/shipment-items/list', {'shipment_id': shipment['id']})
            body = {
                'shipment_id': shipment['id'],
                'expected_plan_revision': current['plan_revision'],
                'container_type_code': container,
                'container_ownership': ownership,
                'planned_quantity': quantity,
                'idempotency_key': str(uuid.uuid4()),
            }
            return (await api.post('/api/v1/shipment-items/add', body, expected=201))['item']

        async def create_transportations(self, item, quantity, expected=201, **request):
            body = {
                'item_id': item['id'],
                'expected_revision': item['revision'],
                'quantity': quantity,
                'idempotency_key': str(uuid.uuid4()),
                **request,
            }
            return await api.post(
                '/api/v1/shipment-items/create-transportations', body, expected=expected
            )

        async def planned_transportations(self, quantity=5, route=(), **item):
            """Поставка с одной позицией плана и созданными по ней перевозками."""
            shipment = await self.create(route)
            created = await self.add_item(shipment, quantity, **item)
            result = await self.create_transportations(created, quantity)
            return shipment, result['item'], result['transportation_ids']

    return Shipments()


@pytest.fixture(autouse=True)
def shipment_dictionaries(pgsql, service_source_dir):
    # Testsuite очищает таблицы между тестами; справочник берётся из той же миграции.
    migration = service_source_dir / 'postgresql/schemas/logistics/V0001__baseline.sql'
    statement = 'INSERT INTO shipment_dictionary_values'
    seed = migration.read_text().split(statement, 1)[1].split(';', 1)[0]
    with pgsql['logistics'].cursor() as cursor:
        cursor.execute(statement + seed)


@pytest.fixture(autouse=True)
def auth_jwks(mockserver, auth_key):
    @mockserver.json_handler('/auth/jwks')
    def jwks(request):
        return {'keys': [auth_key.jwk]}


@pytest.fixture(autouse=True)
def organization_access(mockserver):
    from tests.support.organization_access import install

    install(mockserver, USERS)


@pytest.fixture(autouse=True)
def organization_administration(mockserver):
    @mockserver.json_handler('/api/organizations/administration/check')
    def administration(request):
        token = request.headers['Authorization'].split()[1].split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(token + '=' * (-len(token) % 4)))
        expected = USERS.get(claims['sub'])
        if expected != request.json['organization_id']:
            return mockserver.make_response(
                status=403, json={'error': 'forbidden', 'message': 'Forbidden'}
            )
        return {'organization_id': expected}


@pytest.fixture(autouse=True)
def employee_directory(mockserver):
    @mockserver.json_handler('/api/organizations/employees/list')
    def employees(request):
        subject = request.json.get('subject')
        items = [
            {'subject': 'logist-author', 'display_name': 'Иванов Иван'},
            {'subject': 'logist-default', 'display_name': 'Петров Пётр'},
        ]
        return {'items': [item for item in items if not subject or item['subject'] == subject]}


@pytest.fixture(autouse=True)
def counterparties(mockserver):
    @mockserver.json_handler('/api/v1/counterparties/get')
    def get(request):
        return {
            'counterparty': {
                'id': request.json['id'],
                'name': 'Контрагент',
                'revision': 1,
                'archived': False,
                'own_company': False,
                'legal_name': None,
                'country_code': None,
                'tax_id': None,
                'registration_id': None,
                'legal_address': None,
                'roles': ['customer', 'carrier'],
                'contacts': [],
                'logist': None,
            }
        }


class Directory:
    """Справочник сервиса transport_locations: выдаёт только неархивные записи."""

    def __init__(self):
        self.items = {}
        self.archived = set()

    def archive(self, identifier):
        self.archived.add(identifier)

    def batch(self, ids):
        return [self.items[i] for i in ids if i in self.items and i not in self.archived]


@pytest.fixture(autouse=True)
def route_locations(mockserver):
    class RouteLocations(Directory):
        def add(self, kind, name, country_code, code=None):
            item = {'id': str(uuid.uuid4()), 'kind': kind, 'name': name, 'country_code': country_code}
            if code is not None:
                item['code'] = code
            self.items[item['id']] = item
            return item

    directory = RouteLocations()

    @mockserver.json_handler('/api/v1/route-locations/get-batch')
    def lookup(request):
        return {'items': directory.batch(request.json['ids'])}

    return directory


def railway_station_id(esr_code):
    return str(uuid.UUID(hashlib.md5(f'broker:railway:esr:{esr_code}'.encode()).hexdigest()))


@pytest.fixture(autouse=True)
def railway_stations(mockserver):
    class RailwayStations(Directory):
        def add(self, esr_code, name, country_code):
            identifier = railway_station_id(esr_code)
            self.items[identifier] = {
                'id': identifier, 'esr_code': esr_code, 'name': name, 'country_code': country_code,
            }
            return self.items[identifier]

    directory = RailwayStations()

    @mockserver.json_handler('/api/v1/railway-stations/get-batch')
    def lookup(request):
        return {'items': directory.batch(request.json['ids'])}

    return directory


@pytest.fixture(autouse=True)
def notifications_receiver(mockserver):
    @mockserver.json_handler('/api/internal/v1/events/publish')
    def receive(request):
        return {'accepted': True}

    return receive
