#!/usr/bin/env python3
"""Изолированный запуск сервисов с временным PostgreSQL и тестовым OIDC."""

import contextlib
import http.server
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

import psycopg2
import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests/support'))
from auth_tokens import SigningKey

ORGANIZATION = '11111111-1111-4111-8111-111111111111'
CUSTOMER = '33333333-3333-4333-8333-333333333333'
USER_PERMISSIONS = [
    'counterparties.read',
    'organizations.read_employees',
    'transport_locations.read',
    'shipments.read',
    'shipments.write',
    'shipments.create',
    'shipments.create_transportations',
    'transportations.read',
    'transportations.write',
]


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def post(port, path, body, token, expected=200):
    request = urllib.request.Request(
        f'http://127.0.0.1:{port}{path}',
        data=body if isinstance(body, bytes) else json.dumps(body).encode(),
        headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token},
    )
    try:
        response = urllib.request.urlopen(request, timeout=5)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        data = response.read()
        assert response.status == expected, (request.full_url, response.status, data.decode())
        return json.loads(data)


@contextlib.contextmanager
def environment(build, permissions=USER_PERMISSIONS, handler=None):
    with tempfile.TemporaryDirectory(
        prefix='broker-smoke-'
    ) as directory, contextlib.ExitStack() as stack:
        work = Path(directory)
        key = SigningKey(work / 'key.pem', 'smoke-key')
        pgport = free_port()
        pg_bin = Path(os.environ.get('POSTGRES_BIN', '/usr/lib/postgresql/16/bin'))
        subprocess.run(
            [str(pg_bin / 'initdb'), '-D', str(work / 'pg'), '-A', 'trust', '-U', 'smoke'],
            check=True,
            capture_output=True,
        )
        subprocess.run(
            [
                str(pg_bin / 'pg_ctl'),
                '-D',
                str(work / 'pg'),
                '-l',
                str(work / 'postgres.log'),
                '-o',
                f'-p {pgport} -h 127.0.0.1 -k {directory}',
                '-w',
                'start',
            ],
            check=True,
            capture_output=True,
        )
        stack.callback(
            lambda: subprocess.run(
                [str(pg_bin / 'pg_ctl'), '-D', str(work / 'pg'), '-m', 'immediate', 'stop'],
                capture_output=True,
            )
        )

        class Oidc(http.server.BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_GET(self):
                self.respond({'keys': [key.jwk]})

            def do_POST(self):
                data = self.rfile.read(int(self.headers.get('Content-Length', '0')))
                if self.path == '/access':
                    self.respond({'organization_id': ORGANIZATION, 'permissions': permissions})
                elif handler:
                    status, result = handler(self.path, data, self.headers.get('Authorization'))
                    self.respond(result, status)
                else:
                    self.send_error(404)

            def respond(self, value, status=200):
                data = json.dumps(value).encode()
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        oidc = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Oidc)
        stack.callback(oidc.server_close)
        threading.Thread(target=oidc.serve_forever, daemon=True).start()
        stack.callback(oidc.shutdown)
        issuer = f'http://127.0.0.1:{oidc.server_port}'

        def make_token(subject, roles, client='broker-web'):
            return key.token(
                subject,
                roles=roles,
                claims={
                    'iss': issuer,
                    'aud': 'broker-logistics',
                    'azp': client,
                    'resource_access': {'broker-logistics': {'roles': roles}},
                },
            )

        admin = psycopg2.connect(host='127.0.0.1', port=pgport, user='smoke', dbname='postgres')
        admin.autocommit = True
        stack.callback(admin.close)
        def migrate(service):
            with admin.cursor() as cursor:
                cursor.execute(f'CREATE DATABASE "{service}"')
            db = psycopg2.connect(host='127.0.0.1', port=pgport, user='smoke', dbname=service)
            with contextlib.closing(db), db, db.cursor() as cursor:
                schemas = ROOT / 'services' / service / 'postgresql/schemas' / service
                for migration in sorted(schemas.glob('V*.sql')):
                    cursor.execute(migration.read_text())

        initialized = set()
        reservations = {}

        def reserve_port():
            # Удерживаем порт до запуска реплики, чтобы его не занял другой listener smoke.
            listener = stack.enter_context(socket.socket())
            listener.bind(('127.0.0.1', 0))
            port = listener.getsockname()[1]
            reservations[port] = listener
            return port

        def start(service, index=0, overrides=None):
            if service not in initialized:
                migrate(service)
                initialized.add(service)
            source = ROOT / 'services' / service
            # Полный static_config собирается вместе с сервисом.
            config = yaml.safe_load((build / 'services' / service / 'generated/static_config.yaml').read_text())
            variables = yaml.safe_load((source / 'configs/config_vars.yaml').read_text())
            port, monitor = reserve_port(), reserve_port()
            variables.update(
                {
                    'server-port': port,
                    'monitor-port': monitor,
                    'pg-connection': f'postgresql://smoke@127.0.0.1:{pgport}/{service}',
                    'auth-issuer': issuer,
                    'auth-jwks-url': issuer + '/jwks',
                    'auth-allow-http': True,
                    'organization-access-url': issuer + '/access',
                    'logger-level': 'warning',
                }
            )
            variables.update(overrides or {})
            config_path = work / f'{service}-{index}.yaml'
            vars_path = work / f'{service}-{index}-vars.yaml'
            config_path.write_text(yaml.safe_dump(config))
            vars_path.write_text(yaml.safe_dump(variables))
            log = stack.enter_context((work / f'{service}-{index}.log').open('w+'))
            reservations.pop(port).close()
            reservations.pop(monitor).close()
            process = subprocess.Popen(
                [
                    str(build / f'services/{service}/{service}'),
                    '--config',
                    str(config_path),
                    '--config_vars',
                    str(vars_path),
                ],
                stdout=log,
                stderr=log,
            )

            def stop():
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()

            stack.callback(stop)
            for _ in range(100):
                if process.poll() is not None:
                    log.seek(0)
                    raise RuntimeError(log.read())
                try:
                    with urllib.request.urlopen(
                        f'http://127.0.0.1:{monitor}/ping', timeout=0.2
                    ) as response:
                        if response.status == 200:
                            return port
                except (OSError, urllib.error.HTTPError):
                    time.sleep(0.1)
            raise RuntimeError(f'{service} не готов')

        yield start, make_token, issuer
