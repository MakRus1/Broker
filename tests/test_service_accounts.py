"""Проверка деклараций и одинаковых привязок служебной авторизации в окружениях."""

from copy import deepcopy
import tempfile
import shutil
import yaml
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/openapi_gen'))
from service_accounts import load, policy, provision, secret_key, variables


class ServiceAccountsTest(unittest.TestCase):
    def test_environments_use_same_accounts_and_secret_keys(self):
        accounts = load(ROOT)
        credentials = {secret_key(account): 'private' for account in accounts.values()}
        for base in ['http://keycloak:8080', 'https://keycloak.example:8443']:
            value = variables(accounts, 'logistics', credentials, base + '/token')
            self.assertTrue(value['dispatcher-enabled'])
            self.assertEqual(value['dispatcher-client-id'], 'logistics-dispatcher')
            self.assertEqual(value['dispatcher-client-secret'], 'private')
            self.assertEqual(value['dispatcher-token-url'], base + '/token')
            manager = variables(accounts, 'organizations', credentials, base + '/token')
            self.assertEqual(manager['users-client-id'], 'organizations-manager')
            self.assertEqual(manager['users-client-secret'], 'private')
        self.assertEqual(variables(accounts, 'configs', credentials, 'unused'), {})

    def test_invalid_account_is_rejected(self):
        original = load(ROOT)['logistics-dispatcher']
        for patch in [
            {'client_id': '../escape'},
            {'permissions': 'notifications.publish'},
            {'permissions': ['same', 'same']},
            {'audience': ''},
            {'config': {}},
            {'keycloak_roles': {'realm-management': ['view-users', 'view-users']}},
            {'unexpected': True},
        ]:
            value = {
                key: value for key, value in original.items() if key not in {'service', 'alias'}
            }
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                policy({'service_accounts': {'worker': {**deepcopy(value), **patch}}})

    def test_provider_trusts_clients_that_request_the_permission(self):
        from service_accounts import trusted_clients

        self.assertEqual(
            trusted_clients(ROOT, ['notifications.publish', 'shipments.ensure_created', 'x.y']),
            {
                'notifications.publish': ['logistics-dispatcher', 'sales-dispatcher'],
                'shipments.ensure_created': ['sales-dispatcher'],
                'x.y': [],
            },
        )

    def test_invalid_repository_binding_fails_before_provisioning(self):
        for patch in [
            {'permissions': ['missing.create']},
            {'permissions': ['shipments.write']},
            {
                'config': {
                    'client_id': 'missing',
                    'client_secret': 'dispatcher-client-secret',
                    'token_url': 'dispatcher-token-url',
                }
            },
        ]:
            with self.subTest(patch=patch), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                for source in (ROOT / 'services').glob('*/service.yaml'):
                    target = root / 'services' / source.parent.name
                    (target / 'configs').mkdir(parents=True)
                    shutil.copy(source, target / 'service.yaml')
                    if (source.parent / 'permissions.yaml').exists():
                        shutil.copy(source.parent / 'permissions.yaml', target / 'permissions.yaml')
                    shutil.copy(
                        source.parent / 'configs/config_vars.yaml',
                        target / 'configs/config_vars.yaml',
                    )
                path = root / 'services/logistics/service.yaml'
                spec = yaml.safe_load(path.read_text())
                spec['service_accounts']['dispatcher'].update(patch)
                path.write_text(yaml.safe_dump(spec))
                with self.assertRaises(ValueError):
                    load(root)

    def test_provision_creates_missing_role_and_grants_only_declared_access(self):
        account = load(ROOT)['logistics-dispatcher']
        for existing in [False, True]:
            with self.subTest(existing=existing):
                lookups = iter([([{'id': 'worker'}] if existing else []), [{'id': 'worker'}]])

                def call(path, value=None, method=None):
                    if value is not None:
                        return None
                    if path == 'clients?clientId=logistics-dispatcher':
                        return next(lookups)
                    return {
                        'clients/worker/service-account-user': {'id': 'subject'},
                        'clients?clientId=broker-logistics': [{'id': 'resource'}],
                        'clients/resource/roles': [],
                        **{
                            'clients/resource/roles/' + code: {'id': 'role-' + code, 'name': code}
                            for code in account['permissions']
                        },
                    }[path]

                api = Mock(side_effect=call)
                subjects = provision(
                    api, {'worker': account}, {'logistics-dispatcher-secret': 'private'}
                )
                self.assertEqual(subjects, {'logistics-dispatcher': 'subject'})
                for code in account['permissions']:
                    api.assert_any_call('clients/resource/roles', {'name': code})
                api.assert_any_call(
                    'users/subject/role-mappings/clients/resource',
                    [{'id': 'role-' + code, 'name': code} for code in account['permissions']],
                )
                desired = next(
                    item.args[1]
                    for item in api.call_args_list
                    if item.args[0] in {'clients', 'clients/worker'} and len(item.args) > 1
                )
                self.assertFalse(desired['fullScopeAllowed'])
                self.assertFalse(desired['directAccessGrantsEnabled'])
                self.assertEqual(
                    desired['protocolMappers'][0]['config']['included.client.audience'],
                    'broker-logistics',
                )
