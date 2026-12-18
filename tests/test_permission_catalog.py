"""Каталоги прав сервисов и их синхронизация с Organizations."""

import sys
from unittest.mock import patch
from pathlib import Path
import tempfile
import unittest
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from permission_catalog import load, register, sync_body
from openapi_gen.permissions import catalog


class PermissionCatalogTest(unittest.TestCase):
    def test_sales_write_requires_references_without_operational_finance_access(self):
        values = load(ROOT)
        selected = set()
        pending = ['sales.write']
        while pending:
            code = pending.pop()
            if code in selected:
                continue
            selected.add(code)
            pending.extend(values[code]['requires'])
        self.assertTrue({
            'transport_locations.read', 'finance.read_calculation_settings',
            'finance.read_financial_labels',
        } <= selected)
        self.assertTrue(selected.isdisjoint({
            'finance.read_service_charges', 'finance.read_invoices',
            'finance.read_payments', 'shipments.read', 'shipments.write',
            'transportations.read',
        }))

    def test_shipment_creation_and_editing_are_independent(self):
        values = load(ROOT)
        self.assertEqual(values['shipments.create']['scope'], 'organization')
        self.assertEqual(values['shipments.create']['requires'], ['shipments.read'])
        self.assertNotIn('shipments.create', values['shipments.write']['requires'])
        self.assertEqual(values['shipments.ensure_created']['scope'], 'service')

    def test_cross_module_handlers_declare_their_dependencies(self):
        values = load(ROOT)
        cases = {
            'finance.read_invoices': {'counterparties.read_bank_accounts', 'contracts.read'},
            'sales.read': {'finance.read_calculation_settings'},
            'transportations.write': {'counterparties.read'},
            'shipments.create_transportations': {'shipments.write', 'transportations.write'},
        }
        for code, required in cases.items():
            self.assertIn(code, values)
            self.assertLessEqual(required, set(values[code]['requires']), code)
        self.assertEqual(values['shipments.create_transportations']['scope'], 'organization')
        contract = yaml.safe_load(
            (ROOT / 'services/logistics/docs/api/shipment_items.yaml').read_text()
        )
        self.assertEqual(
            contract['paths']['/api/v1/shipment-items/create-transportations']['post']['x-permission'],
            'shipments.create_transportations',
        )

    def test_default_roles_use_active_organization_permissions(self):
        # Стандартные роли создаются SQL-запросом при создании организации; удалённое или
        # переименованное право и неполные зависимости должны ломать CI, а не роли.
        import re

        rights = load(ROOT)
        query = (ROOT / 'services/organizations/postgresql/queries/create_default_roles.sql').read_text()
        roles = re.findall(r"'([a-z_]+)', '[^']*', '[^']*',\s*ARRAY\[([^\]]*)\]", query)
        # Администратор получает все права организации из каталога при её создании.
        self.assertIn("ARRAY(SELECT code FROM permission_catalog WHERE scope = 'organization'", query)
        self.assertEqual([role for role, _ in roles], ['operator', 'viewer'])
        for role, values in roles:
            codes = re.findall(r"'([^']+)'", values)
            for code in codes:
                self.assertIn(code, rights, role)
                self.assertEqual(rights[code]['scope'], 'organization', code)
                for dependency in rights[code]['requires']:
                    self.assertIn(dependency, codes, f'{role}: {code} требует {dependency}')

    def test_sync_sends_only_rights_of_the_service_with_service_token(self):
        values = load(ROOT)
        owner = values['shipments.read']['owner']
        body = sync_body(owner, values)
        self.assertEqual(body['owner'], owner)
        self.assertIn('shipments.read', {entry['code'] for entry in body['permissions']})
        self.assertTrue(all(values[entry['code']]['owner'] == owner for entry in body['permissions']))
        self.assertEqual(sync_body('web_bff', values), dict(owner='web_bff', permissions=[]))
        # Служебные права в Organizations не отправляются: их проверяет поставщик по client_id.
        self.assertNotIn('shipments.ensure_created', {entry['code'] for entry in body['permissions']})
        with patch('release_catalog_api.request_json', side_effect=[{'access_token': 'token'}, {'success': True}]) as request:
            register('http://organizations', 'http://auth/token', 'secret', body)
        self.assertEqual(request.call_args_list[0].args[1]['client_id'], 'permission-publisher')
        self.assertEqual(request.call_args.args[0], 'http://organizations/api/internal/permissions/catalog/sync')
        self.assertEqual(request.call_args.args[1], body)
        self.assertEqual(request.call_args.args[2], 'token')

    def test_sync_passes_removal_mode(self):
        from contextlib import contextmanager
        from permission_catalog import sync

        @contextmanager
        def forward(kubectl, name):
            yield 'http://' + name

        body = dict(owner='logistics', permissions=[])
        for mode in (False, True):
            with patch('release_catalog_api.forward_service', forward), patch(
                'permission_catalog.register', return_value={'success': True}
            ) as register_call:
                sync(['kubectl'], body, 'secret', remove_missing=mode)
            self.assertEqual(register_call.call_args.args[0], 'http://organizations')
            self.assertEqual(register_call.call_args.args[3], {**body, 'remove_missing': mode})
        self.assertNotIn('remove_missing', body)

    def test_incomplete_roles_are_reported(self):
        import io
        from permission_catalog import report_incomplete_roles

        output = io.StringIO()
        with patch('sys.stdout', output):
            report_incomplete_roles('logistics', {'success': True, 'incomplete_roles': []})
            report_incomplete_roles('logistics', {'success': True, 'incomplete_roles': [{
                'organization_id': 'org', 'role_id': 'operator',
                'permission': 'shipments.write', 'missing': ['shipments.read'],
            }]})
        self.assertIn('роль operator: shipments.write требует shipments.read', output.getvalue())
        self.assertEqual(output.getvalue().count('Права logistics'), 1)

    def test_code_prefix_does_not_have_to_match_the_service(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'services/logistics').mkdir(parents=True)
            (root / 'services/logistics/permissions.yaml').write_text(yaml.safe_dump({
                'shipments.read': dict(name='Чтение', group='Поставки', scope='organization', requires=[]),
            }))
            self.assertEqual(catalog(root, yaml.SafeLoader)['shipments.read']['owner'], 'logistics')

    def test_invalid_catalog(self):
        for entries in [
            {
                'shipments.write': {
                    'name': 'Запись',
                    'group': 'Поставки',
                    'scope': 'organization',
                    'requires': ['missing.read'],
                }
            },
            {
                'shipments.read': {
                    'name': 'Чтение',
                    'group': 'Поставки',
                    'scope': 'organization',
                    'requires': ['shipments.read'],
                }
            },
        ]:
            with self.subTest(entries=entries), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                directory = root / 'services/shipments'
                directory.mkdir(parents=True)
                (directory / 'permissions.yaml').write_text(yaml.safe_dump(entries))
                with self.assertRaises(ValueError):
                    catalog(root, yaml.SafeLoader)

    def test_code_is_declared_by_one_service(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for name in ('first', 'second'):
                (root / 'services' / name).mkdir(parents=True)
                (root / 'services' / name / 'permissions.yaml').write_text(yaml.safe_dump({
                    'shared.read': dict(name='Чтение', group='Группа', scope='organization', requires=[]),
                }))
            with self.assertRaisesRegex(ValueError, 'уже объявлено'):
                catalog(root, yaml.SafeLoader)

    def test_replaces_renamed_permission(self):
        def right(**extra):
            return dict(name='Право', group='Группа', scope='organization', requires=[], **extra)

        def build(services):
            temporary = tempfile.TemporaryDirectory()
            self.addCleanup(temporary.cleanup)
            root = Path(temporary.name)
            for name, entries in services.items():
                (root / 'services' / name).mkdir(parents=True)
                (root / 'services' / name / 'permissions.yaml').write_text(yaml.safe_dump(entries))
            return root

        root = build({'logistics': {
            'shipments.export_pdf': right(replaces=['shipments.export']),
            'shipments.export_xlsx': right(replaces=['shipments.export']),
            'shipments.read': right(),
        }})
        values = catalog(root, yaml.SafeLoader)
        self.assertEqual(values['shipments.read']['replaces'], [])
        body = sync_body('logistics', values)
        by_code = {entry['code']: entry for entry in body['permissions']}
        self.assertEqual(by_code['shipments.export_pdf']['replaces'], ['shipments.export'])
        # Без переименования поле не передаётся: аннотация прежних каталогов не меняется.
        self.assertNotIn('replaces', by_code['shipments.read'])
        for services, message in [
            ({'logistics': {'a.new': right(replaces=['a.old']), 'a.old': right()}}, 'всё ещё объявлено'),
            ({'first': {'a.new': right(replaces=['a.old'])},
              'second': {'b.new': right(replaces=['a.old'])}}, 'разных сервисов'),
            ({'logistics': {'a.new': right(replaces=['a.new'])}}, 'replaces'),
            ({'logistics': {'a.new': right(replaces='a.old')}}, 'replaces'),
        ]:
            with self.subTest(services=services), self.assertRaisesRegex(ValueError, message):
                catalog(build(services), yaml.SafeLoader)


class ServicePermissionsTest(unittest.TestCase):
    def test_only_owned_and_explicit_permissions_with_transitive_dependencies(self):
        from openapi_gen.permissions import selected

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            def write(service, values):
                (root / 'services' / service).mkdir(parents=True, exist_ok=True)
                (root / 'services' / service / 'permissions.yaml').write_text(yaml.safe_dump(values))
            def right(requires=()):
                return dict(name='Право', group='Группа', scope='organization', requires=list(requires))
            write('provider', {
                'provider.read': right(),
                'provider.write': right(['provider.read']),
                'provider.manage': right(['provider.write']),
                'provider.unused': right(),
            })
            service = root / 'services/consumer'
            service.mkdir(parents=True)
            (service / 'docs/api').mkdir(parents=True)
            (service / 'docs/api/a.yaml').write_text(yaml.safe_dump({'paths': {
                '/read': {'post': {'x-permission': 'authenticated'}},
                '/manage': {'post': {'x-permission': 'provider.manage'}},
            }}))
            (service / 'service.yaml').write_text(yaml.safe_dump({'auth': {}}))
            before = selected(service, yaml.SafeLoader, root)
            self.assertEqual(set(before), {'provider.read', 'provider.write', 'provider.manage'})
            write('unrelated', {'unrelated.read': right()})
            self.assertEqual(before, selected(service, yaml.SafeLoader, root))
            write('consumer', {'consumer.read': right()})
            self.assertIn('consumer.read', selected(service, yaml.SafeLoader, root))

    def test_service_account_permissions_and_unknown_right(self):
        from openapi_gen.permissions import selected

        with tempfile.TemporaryDirectory() as temporary:
            service = Path(temporary) / 'consumer'
            service.mkdir()
            manifest = service / 'service.yaml'
            manifest.write_text(yaml.safe_dump({'service_accounts': {'worker': {
                'permissions': ['shipments.ensure_created']
            }}}))
            self.assertIn('shipments.ensure_created', selected(service, yaml.SafeLoader))
            (service / 'docs/api').mkdir(parents=True)
            (service / 'docs/api/a.yaml').write_text(yaml.safe_dump(
                {'paths': {'/read': {'post': {'x-permission': 'missing.read'}}}}))
            with self.assertRaisesRegex(ValueError, 'missing.read'):
                selected(service, yaml.SafeLoader)
