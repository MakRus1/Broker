#!/usr/bin/env python3
"""Изолированный smoke двух реплик Logistics с общим PostgreSQL и тестовым OIDC."""

import argparse
import contextlib
from datetime import datetime, timezone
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
from uuid import uuid4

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
        data=json.dumps(body).encode(),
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


def run(build):
    with tempfile.TemporaryDirectory(
        prefix='broker-logistics-smoke-'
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
                self.rfile.read(int(self.headers.get('Content-Length', '0')))
                self.respond({'organization_id': ORGANIZATION, 'permissions': USER_PERMISSIONS})

            def respond(self, value):
                data = json.dumps(value).encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        oidc = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Oidc)
        stack.callback(oidc.server_close)
        threading.Thread(target=oidc.serve_forever, daemon=True).start()
        stack.callback(oidc.shutdown)
        issuer = f'http://127.0.0.1:{oidc.server_port}'

        def make_token(subject, roles):
            return key.token(
                subject,
                roles=roles,
                claims={
                    'iss': issuer,
                    'aud': 'broker-logistics',
                    'azp': 'broker-web',
                    'resource_access': {'broker-logistics': {'roles': roles}},
                },
            )

        admin = psycopg2.connect(host='127.0.0.1', port=pgport, user='smoke', dbname='postgres')
        admin.autocommit = True
        stack.callback(admin.close)
        with admin.cursor() as cursor:
            cursor.execute('CREATE DATABASE logistics')
        db = psycopg2.connect(host='127.0.0.1', port=pgport, user='smoke', dbname='logistics')
        stack.callback(db.close)
        with db.cursor() as cursor:
            for migration in sorted(
                (ROOT / 'services/logistics/postgresql/schemas/logistics').glob('V*.sql')
            ):
                cursor.execute(migration.read_text())
        db.commit()

        reservations = {}

        def reserve_port():
            # Удерживаем порт до запуска реплики, чтобы его не занял другой listener smoke.
            listener = stack.enter_context(socket.socket())
            listener.bind(('127.0.0.1', 0))
            port = listener.getsockname()[1]
            reservations[port] = listener
            return port

        def start(index):
            service = 'logistics'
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

        replicas = [start(index) for index in range(2)]
        token = make_token('author', USER_PERMISSIONS)
        stages = [{'id': str(uuid4()), 'type': kind} for kind in ['sea', 'pickup']]
        shipment = post(
            replicas[0],
            '/api/v1/shipments/create',
            {
                'customer_id': CUSTOMER,
                'logist': None,
                'idempotency_key': 'create-shipment',
                'route_segments': stages,
                'incoterms': 'FOB',
            },
            token,
            201,
        )['shipment']
        item = post(
            replicas[1],
            '/api/v1/shipment-items/add',
            {
                'shipment_id': shipment['id'],
                'expected_plan_revision': 1,
                'container_type_code': '40HC',
                'container_ownership': 'COC',
                'planned_quantity': 5,
                'idempotency_key': 'add-item',
            },
            token,
            201,
        )['item']
        # Перевозки создаются в одной транзакции с позицией; редакция защищает от гонки реплик.
        created = []
        for index, quantity in enumerate([3, 2]):
            request = {
                'item_id': item['id'],
                'expected_revision': item['revision'],
                'quantity': quantity,
                'idempotency_key': 'create-' + str(index),
            }
            result = post(
                replicas[index], '/api/v1/shipment-items/create-transportations', request, token, 201
            )
            assert len(result['transportation_ids']) == quantity
            # Повтор на другой реплике возвращает тот же результат.
            assert post(
                replicas[1 - index],
                '/api/v1/shipment-items/create-transportations',
                request,
                token,
                201,
            ) == result
            created += result['transportation_ids']
            item = result['item']
        assert len(set(created)) == 5
        for replica in replicas:
            result = post(
                replica, '/api/v1/transportations/list',
                {'filters': [{'field': 'shipment_id', 'values': [shipment['id']]}]}, token
            )
            assert {value['id'] for value in result['items']} == set(created)
        counter = post(
            replicas[0], '/api/v1/shipment-items/list', {'shipment_id': shipment['id']}, token
        )['items'][0]
        assert (counter['created_quantity'], counter['available_quantity']) == (5, 0)
        manual = post(
            replicas[0],
            '/api/v1/transportations/create',
            {
                'id': str(uuid4()),
                'shipment_id': shipment['id'],
                'type': 'container',
                'container_number': 'CSQU3054383',
                'hazardous': False,
            },
            token,
        )['transportation']
        assert [stage['id'] for stage in manual['route_segments']] == [
            stage['id'] for stage in stages
        ]
        assert manual['incoterms'] == 'FOB'
        assert manual['container_number'] == 'CSQU3054383'
        assert 'number' not in manual
        manual = post(
            replicas[1],
            '/api/v1/transportation-actuals/record',
            {
                'transportation_id': manual['id'],
                'expected_revision': 1,
                'route_segment_id': stages[1]['id'],
                'event_kind': 'departure',
                'occurred_at': '2026-10-20T09:00:00Z',
            },
            token,
        )['transportation']
        # Ручная перевозка сначала без контейнерных данных, затем меняет группу плана.
        unclassified = post(replicas[0], '/api/v1/shipment-items/list',
            {'shipment_id': shipment['id']}, token)
        assert unclassified['unplanned_items'] == [{'quantity': 1}]
        for ownership, created, excess in [('COC', 6, 1), ('SOC', 5, 0)]:
            manual = post(replicas[0], '/api/v1/transportations/update', {
                'transportation_id': manual['id'], 'expected_revision': manual['revision'],
                'type': 'container', 'hazardous': False, 'container_type_code': '40HC',
                'container_ownership': ownership, 'container_number': 'CSQU3054383',
            }, token)['transportation']
            counts = post(replicas[1], '/api/v1/shipment-items/list',
                {'shipment_id': shipment['id']}, token)
            assert counts['items'][0]['created_quantity'] == created
            assert counts['items'][0]['excess_quantity'] == excess
        assert counts['unplanned_items'] == [
            {'container_type_code': '40HC', 'container_ownership': 'SOC', 'quantity': 1}]
        current = post(replicas[0], '/api/v1/shipments/get', {'shipment_id': shipment['id']}, token)[
            'shipment'
        ]
        update = {
            'shipment_id': shipment['id'],
            'expected_revision': current['revision'],
            'reference': '',
        }
        denied = post(
            replicas[1],
            '/api/v1/shipments/update',
            {**update, 'route_segments': [stages[0]]},
            token,
            409,
        )
        assert denied['error'] == 'route_segment_in_use'
        post(
            replicas[0],
            '/api/v1/shipments/update',
            {
                **update,
                'route_segments': list(reversed(stages)),
                'incoterms': 'CIF',
            },
            token,
        )
        inherited = post(
            replicas[0], '/api/v1/transportations/get', {'transportation_id': manual['id']}, token
        )['transportation']
        assert inherited['incoterms'] == 'CIF'
        actual_departure = datetime.fromisoformat(
            inherited['route_segments'][0]['actual_departure_at'].replace('Z', '+00:00')
        )
        assert actual_departure == datetime(2026, 10, 20, 9, tzinfo=timezone.utc)
        assert inherited['route_segments'][0]['id'] == stages[1]['id']
        print(
            'OK: 2 реплики Logistics; перевозки по позиции без дублей, ручное создание, наследование и защита маршрута'
        )


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build-dir', type=Path, required=True)
    run(parser.parse_args().build_dir.resolve())
