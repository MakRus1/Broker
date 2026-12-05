from datetime import datetime
# SERVICE_TESTS_BEGIN
import pytest
from testsuite.databases.pgsql import discover
@pytest.fixture(scope='session')
def initial_data_path(service_source_dir):
    return [service_source_dir / 'postgresql/data']
@pytest.fixture(scope='session')
def pgsql_local(service_source_dir, pgsql_local_create):
    databases = discover.find_schemas('sales', [service_source_dir / 'postgresql/schemas'])
    return pgsql_local_create(list(databases.values()))
pytest_plugins = ['pytest_userver.plugins.core', 'pytest_userver.plugins.postgresql']
# SERVICE_TESTS_END


@pytest.fixture(scope='session')
async def service_http_ping_url(monitor_baseurl):
    # Готовность проверяется на внутреннем listener до первого запроса testsuite.
    return monitor_baseurl.rstrip('/') + '/ping'



from tests.support.auth_tokens import ISSUER, SigningKey

ORGANIZATION = '11111111-1111-4111-8111-111111111111'
OTHER_ORGANIZATION = '22222222-2222-4222-8222-222222222222'
USERVER_CONFIG_HOOKS = ['configure_auth']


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
        config_vars['client-transport_locations-base-url'] = mockserver_info.base_url
        config_vars['client-finance-base-url'] = mockserver_info.base_url
        config_vars['client-logistics-base-url'] = mockserver_info.base_url
        config_vars['client-notifications-base-url'] = mockserver_info.base_url
        config_vars['client-counterparties-base-url'] = mockserver_info.base_url
        config_vars['client-organizations-base-url'] = mockserver_info.base_url

    return patch


@pytest.fixture(autouse=True)
def auth_jwks(mockserver, auth_key):
    @mockserver.json_handler('/auth/jwks')
    def jwks(request):
        return {'keys': [auth_key.jwk]}


@pytest.fixture(autouse=True)
def organization_access(mockserver):
    from tests.support.organization_access import install

    install(mockserver, {'author': ORGANIZATION, 'other': OTHER_ORGANIZATION})


@pytest.fixture
def api(service_client, auth_key):
    class Client:
        async def post(self, path, body, *, user='author', roles=None, expected=200):
            roles = (
                roles
                if roles is not None
                else ['sales.read', 'sales.write', 'shipments.read', 'shipments.write', 'shipments.create', 'sales.create_shipment', 'counterparties.read', 'organizations.read_employees', 'transport_locations.read', 'finance.read_calculation_settings', 'finance.read_financial_labels']
            )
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
            assert response.status in (
                expected if isinstance(expected, tuple) else (expected,)
            ), response.text
            if response.headers.get('Content-Type', '').startswith('application/json'):
                return response.json()
            return {'message': response.text}

    return Client()



@pytest.fixture(autouse=True)
def administration(mockserver):
    @mockserver.json_handler('/api/organizations/administration/check')
    def check(request):
        return {'organization_id': request.json['organization_id']}

@pytest.fixture(scope='session')
def configure_dispatcher(mockserver_info):
    def patch(config, config_vars):
        components = config['components_manager']['components']
        components['shipment-dispatcher']['load-enabled'] = True
        components['service-token-provider'].update({
            'load-enabled': True, 'endpoint': mockserver_info.url('/service-token'),
            'client-id': 'testsuite-dispatcher', 'client-secret': 'testsuite-secret', 'allow-http': True})
    return patch


@pytest.fixture(autouse=True)
def sales_clock(mocked_time):
    mocked_time.set(datetime.fromisoformat('2026-11-08T12:00:00Z'))
