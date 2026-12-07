"""HTTPS, доступ к служебным endpoint и подключение телеметрии staging."""

import base64
import json
from pathlib import Path
import sys
import tempfile
import subprocess
import shutil
from unittest.mock import patch
import unittest

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import staging_manifest
import staging_lan
from staging_identity import keycloak_script
from test_deployment import RELEASE


class LanTest(unittest.TestCase):
    def test_web_read_retry_preserves_the_regular_ingress(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'lan').mkdir()
            (root / 'lan/enabled').write_text('true\n')
            objects = staging_manifest.render(RELEASE, root)['monitoring']

        route = next(obj for obj in objects if obj['kind'] == 'IngressRoute')
        rule = route['spec']['routes'][0]
        self.assertEqual(route['spec']['tls']['secretName'], 'staging-lan-tls')
        self.assertIn('Host(`web.broker.home.arpa`)', rule['match'])
        self.assertIn('Method(`GET`)', rule['match'])
        self.assertNotIn('/auth/', rule['match'])
        self.assertNotIn('PathPrefix(`/`)', rule['match'])
        self.assertEqual(rule['services'][0]['nativeLB'], False)
        middleware = next(obj for obj in objects if obj['kind'] == 'Middleware')
        self.assertEqual(middleware['spec']['retry'], {'attempts': 2})
        transport = next(obj for obj in objects if obj['kind'] == 'ServersTransport')
        self.assertEqual(transport['spec']['forwardingTimeouts'], {'dialTimeout': '350ms'})
        ingress = next(obj for obj in objects if obj['metadata']['name'] == 'web-bff-lan')
        self.assertNotIn('traefik.ingress.kubernetes.io/router.middlewares',
                         ingress['metadata']['annotations'])

    def test_http_clients_resolve_declared_providers(self):
        with tempfile.TemporaryDirectory() as directory:
            phases = staging_manifest.render(RELEASE, Path(directory))
        for name in staging_manifest.SERVICES:
            manifest = staging_manifest.read_yaml(
                staging_manifest.ROOT / f'services/{name}/service.yaml'
            )
            secret = next(obj for obj in phases['services']
                if obj['kind'] == 'Secret'
                and obj['metadata']['name'].startswith(name.replace('_', '-') + '-vars-'))
            values = yaml.safe_load(base64.b64decode(secret['data']['config_vars.yaml']))
            for alias, client in manifest.get('clients', {}).items():
                provider = client['service']
                defaults = staging_manifest.read_yaml(
                    staging_manifest.ROOT / f'services/{provider}/configs/config_vars.yaml'
                )
                # Административные ручки configs работают на отдельном listener.
                port = defaults['monitor-port' if alias == 'config_admin' else 'server-port']
                with self.subTest(service=name, client=alias):
                    self.assertEqual(values[f'client-{alias}-base-url'],
                        f'http://{provider.replace("_", "-")}.broker-staging.svc.cluster.local:'
                        f'{port}')

    def test_self_approval_is_an_environment_override(self):
        defaults = staging_manifest.read_yaml(
            staging_manifest.ROOT / 'services/configs/configs/config_vars.yaml')
        self.assertFalse(defaults['configs-allow-self-approval'])
        with tempfile.TemporaryDirectory() as directory:
            phases = staging_manifest.render(RELEASE, Path(directory))
            variables = next(obj for obj in phases['services']
                if obj['kind'] == 'Secret' and obj['metadata']['name'].startswith('configs-vars-'))
            values = yaml.safe_load(base64.b64decode(variables['data']['config_vars.yaml']))
            self.assertTrue(values['configs-allow-self-approval'])
            self.assertEqual(values['environment'], 'staging')


    def test_https_and_monitoring_are_explicitly_enabled(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'lan').mkdir()
            (root / 'lan/enabled').write_text('true\n')
            phases = staging_manifest.render(RELEASE, root)
            monitoring = phases['monitoring']
            ingresses = [obj for obj in monitoring if obj['kind'] == 'Ingress']
            self.assertEqual(len(ingresses), 4)
            self.assertTrue(
                all(obj['spec']['tls'][0]['secretName'] == 'staging-lan-tls' for obj in ingresses)
            )
            self.assertFalse(
                any(
                    obj['kind'] == 'Service' and obj['spec'].get('type', 'ClusterIP') != 'ClusterIP'
                    for obj in monitoring
                )
            )
            self.assertEqual(
                len([obj for obj in monitoring if obj['kind'] == 'PersistentVolumeClaim']), 5
            )
            variables = next(
                obj
                for obj in phases['services']
                if obj['kind'] == 'Secret' and obj['metadata']['name'].startswith('admin-bff-vars-')
            )
            values = yaml.safe_load(base64.b64decode(variables['data']['config_vars.yaml']))
            self.assertTrue(values['admin-secure-cookie'])
            self.assertTrue(values['otlp-endpoint'].endswith('cluster.local.:4317'))
            web_variables = next(
                obj
                for obj in phases['services']
                if obj['kind'] == 'Secret' and obj['metadata']['name'].startswith('web-bff-vars-')
            )
            web = yaml.safe_load(base64.b64decode(web_variables['data']['config_vars.yaml']))
            self.assertEqual(web['web-origin'], 'https://web.broker.home.arpa')
            self.assertTrue(web['web-secure-cookie'])
            self.assertFalse(web['auth-allow-http'])
            self.assertTrue(web['web-token-url'].startswith('https://keycloak.'))
            realm_secret = next(
                obj
                for obj in phases['infrastructure']
                if obj['kind'] == 'Secret' and obj['metadata']['name'].startswith('keycloak-realm-')
            )
            realm = json.loads(base64.b64decode(realm_secret['data']['broker-realm.json']))
            clients = {client['clientId']: client for client in realm['clients']}
            self.assertEqual(
                clients['broker-web']['redirectUris'],
                ['https://web.broker.home.arpa/auth/callback'],
            )
            self.assertEqual(
                clients['broker-admin']['redirectUris'],
                ['https://admin.broker.home.arpa/auth/callback'],
            )
            self.assertIn(
                'web.broker.home.arpa', {obj['spec']['rules'][0]['host'] for obj in ingresses}
            )

            self.assertFalse(values['auth-allow-http'])
            self.assertTrue(values['admin-token-url'].startswith('https://keycloak.'))
            self.assertTrue(values['otlp-enabled'])
            bff_config = next(
                obj
                for obj in phases['services']
                if obj['kind'] == 'ConfigMap'
                and obj['metadata']['name'].startswith('admin-bff-config-')
            )
            static = yaml.safe_load(bff_config['data']['static_config.yaml'])
            self.assertEqual(
                static['components_manager']['components']['otlp-logger']['sinks']['logs'],
                'default',
            )
            tempo = next(obj for obj in monitoring
                         if obj['kind'] == 'Deployment' and obj['metadata']['name'] == 'tempo')
            tempo_container = tempo['spec']['template']['spec']['containers'][0]
            self.assertEqual(tempo_container['resources']['limits']['memory'], '1Gi')
            self.assertEqual(tempo_container['env'], [{'name': 'GOMEMLIMIT', 'value': '768MiB'}])
            grafana = next(
                obj
                for obj in monitoring
                if obj['kind'] == 'Deployment' and obj['metadata']['name'] == 'grafana'
            )
            env = {
                item['name']: item
                for item in grafana['spec']['template']['spec']['containers'][0]['env']
            }
            self.assertEqual(env['GF_AUTH_ANONYMOUS_ENABLED']['value'], 'false')
            self.assertIn('secretKeyRef', env['GF_SECURITY_ADMIN_PASSWORD']['valueFrom'])
            collector = next(
                obj
                for obj in monitoring
                if obj['kind'] == 'ConfigMap'
                and obj['metadata']['name'].startswith('collector-settings-')
            )
            telemetry = yaml.safe_load(collector['data']['config.yaml'])
            receiver = telemetry['receivers']['filelog/broker']
            self.assertEqual(receiver['compression'], 'auto')
            self.assertTrue(receiver['retry_on_failure']['enabled'])
            self.assertEqual(telemetry['processors']['batch']['send_batch_max_size'], 256)
            self.assertEqual(staging_manifest.render(RELEASE, root), phases)

    def test_web_localhost_origin_is_separate_without_lan(self):
        with tempfile.TemporaryDirectory() as directory:
            phases = staging_manifest.render(RELEASE, Path(directory))
            variables = next(
                obj
                for obj in phases['services']
                if obj['kind'] == 'Secret' and obj['metadata']['name'].startswith('web-bff-vars-')
            )
            values = yaml.safe_load(base64.b64decode(variables['data']['config_vars.yaml']))
            self.assertEqual(values['web-origin'], 'http://localhost:14080')
            self.assertFalse(values['web-secure-cookie'])

    @unittest.skipUnless(shutil.which('openssl'), 'Нужен OpenSSL')
    def test_adding_web_domain_renews_leaf_without_rotating_ca(self):
        help_text = subprocess.run(['openssl', 'verify', '-help'], capture_output=True, text=True)
        if '-verify_hostname' not in help_text.stdout + help_text.stderr:
            self.skipTest(
                'Нужен OpenSSL с -verify_hostname; на macOS добавьте openssl@3/bin в PATH'
            )
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            ca, cert, key = staging_lan.ensure_tls(folder, ['admin.broker.home.arpa'])
            original_ca = ca.read_bytes()
            original_ca_key = (folder / 'ca.key').read_bytes()
            original_cert = cert.read_bytes()
            staging_lan.ensure_tls(folder, ['admin.broker.home.arpa', 'web.broker.home.arpa'])
            self.assertEqual(ca.read_bytes(), original_ca)
            self.assertEqual((folder / 'ca.key').read_bytes(), original_ca_key)
            self.assertNotEqual(cert.read_bytes(), original_cert)
            renewed = cert.read_bytes()
            staging_lan.ensure_tls(folder, ['admin.broker.home.arpa', 'web.broker.home.arpa'])
            self.assertEqual(cert.read_bytes(), renewed)
            subprocess.run(
                [
                    'openssl',
                    'verify',
                    '-CAfile',
                    str(ca),
                    '-verify_hostname',
                    'web.broker.home.arpa',
                    str(cert),
                ],
                check=True,
                capture_output=True,
            )

    def test_existing_keycloak_sync_adds_web_without_changing_passwords(self):
        script = keycloak_script('https://admin.broker.home.arpa', 'https://web.broker.home.arpa')
        self.assertIn('clientId=broker-web', script)
        self.assertIn('create clients', script)
        self.assertIn('https://web.broker.home.arpa/auth/callback', script)
        # Права организаций выдаёт Organizations: в Keycloak остаётся только platform.admin.
        self.assertNotIn('add-roles', script)
        self.assertNotIn('shipments.read', script)
        self.assertNotIn('set-password', script)
        self.assertNotIn('create users', script)
        with self.assertRaises(ValueError):
            keycloak_script('https://admin.broker.home.arpa', 'https://web.broker.home.arpa/path')

    def test_lan_apply_prepares_tls_and_synchronizes_both_browser_origins(self):
        import staging

        with tempfile.TemporaryDirectory() as directory:
            state = Path(directory)
            (state / 'lan').mkdir()
            (state / 'lan/enabled').write_text('true\n')
            staging_manifest.render(RELEASE, state)

            def run(args, **kwargs):
                stdout = (
                    json.dumps({'serverVersion': {'gitVersion': 'v1.36.5+k3s1'}})
                    if 'version' in args
                    else ''
                )
                return subprocess.CompletedProcess(args, 0, stdout=stdout)

            with patch('staging_postgres.install'), patch('staging.subprocess.run', side_effect=run), patch(
                'staging_lan.initialize'
            ) as initialize, patch(
                'organization_identity.configure_cluster'
            ) as identity_setup, patch(
                'staging_lan.sync_keycloak'
            ) as sync:
                staging.apply(state, 'test-context', [], True)
            initialize.assert_called_once_with(staging.ROOT, state, 'test-context', environment='staging')
            identity_setup.assert_called_once()
            sync.assert_called_once_with(
                'test-context',
                'broker-staging',
                'https://admin.broker.home.arpa',
                'https://web.broker.home.arpa',
            )

    def test_enabled_lan_refuses_to_silently_replace_missing_ca(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / 'enabled').write_text('true\n')
            with self.assertRaisesRegex(ValueError, 'CA'):
                staging_lan.ensure_tls(folder, ['admin.broker.home.arpa'])
