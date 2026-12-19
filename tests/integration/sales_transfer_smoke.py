#!/usr/bin/env python3
"""Повтор доставки согласованного предложения из Sales в Logistics и Finance."""

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from queue import SimpleQueue
import time
from uuid import uuid4

from smoke_environment import CUSTOMER, USER_PERMISSIONS, environment, post

PERMISSIONS = USER_PERMISSIONS + [
    'sales.read', 'sales.write', 'sales.create_shipment',
    'finance.read_calculation_settings', 'finance.read_financial_labels',
    'finance.write_financial_labels', 'finance.read_service_charges',
]
ENSURE = '/api/internal/v1/shipments/ensure-created'
IMPORT = '/api/internal/v1/service-charges/apply-import'
INQUIRIES = '/api/v1/sales/inquiries/'
PROPOSALS = '/api/v1/sales/proposals/'


def identifier():
    return str(uuid4())


def forwarding_lines(segments):
    price = {'currency': 'RUB', 'price_mode': 'gross', 'vat_mode': 'exempt'}
    return [
        {
            'id': identifier(), 'label_id': identifier(), 'supplier_id': identifier(),
            'route_segment_id': segment['id'], 'note': service,
            'unit': 'transportation', 'quantity_milli': 1000,
            'sale': {**price, 'price_minor': sale},
            'purchase': {**price, 'price_minor': purchase},
        }
        for segment, service, sale, purchase in [
            (segments[0], 'Автоперевозка', 800_000, 650_000),
            (segments[1], 'Морской фрахт', 1_800_000, 1_500_000),
            (segments[1], 'Терминальная обработка', 360_000, 310_000),
            (segments[2], 'Вывоз', 700_000, 600_000),
        ]
    ]


def prepare(sales, finance, token):
    # Набор BRK-119 из services/sales/tests/test_proposals.py.
    today = datetime.now(timezone.utc).date()

    def date(days):
        return (today + timedelta(days=days)).isoformat()

    segments = [
        {'id': identifier(), 'type': 'international_road', 'plan': {
            'origin_name': 'Милан', 'destination_name': 'Генуя',
            'departure_date': date(2), 'arrival_date': date(3),
        }},
        {'id': identifier(), 'type': 'sea', 'sea': {
            'voyage': 'Генуя — Новороссийск', 'eta': date(11),
        }},
        {'id': identifier(), 'type': 'pickup', 'plan': {
            'origin_name': 'Новороссийск', 'destination_name': 'Краснодар',
            'departure_date': date(12), 'arrival_date': date(13),
        }},
    ]
    plan = [{'container_type_code': '40HC', 'container_ownership': 'COC', 'planned_quantity': 5}]
    inquiry = {
        'id': identifier(), 'customer_id': CUSTOMER, 'manager_subject': 'author',
        'status': 'draft', 'cargo_description': 'Оборудование',
        'ready_date': date(2), 'desired_delivery_date': date(14),
        'route_segments': segments, 'planned_containers': plan, 'expected_revision': 0,
    }
    post(sales, INQUIRIES + 'save', inquiry, token)
    lines = forwarding_lines(segments)
    for line in lines:
        post(finance, '/api/v1/financial-labels/save', {
            'id': line['label_id'], 'name': line['note'], 'direction': 'both',
            'unit': line['unit'], 'currency': 'RUB', 'vat_mode': 'exempt',
            'vat_rate_basis_points': None, 'note': None, 'archived': False, 'expected_revision': 0,
        }, token)
    proposal = {
        'id': identifier(), 'inquiry_id': inquiry['id'], 'expected_revision': 0,
        'title': 'Морем', 'calculation_date': date(0), 'valid_until': date(22),
        'lines': lines,
    }
    post(sales, PROPOSALS + 'save', proposal, token)
    for revision, action in enumerate(['offer', 'accept'], 1):
        item = post(sales, PROPOSALS + 'action', {
            'id': proposal['id'], 'expected_revision': revision, 'action': action,
        }, token)['item']
    assert item['status'] == 'accepted' and item['revision'] == 3
    return {'id': inquiry['id'], 'expected_revision': 2}, proposal


def snapshot(logistics, finance, shipment_id, token):
    shipments = post(logistics, '/api/v1/shipments/list', {'limit': 2}, token)
    assert [row['id'] for row in shipments['items']] == [shipment_id], shipments
    page = post(finance, '/api/v1/service-charges/list', {
        'scope': {'shipment_id': shipment_id, 'transportation_id': None},
        'limit': 10, 'after': None, 'include_archived': True,
    }, token)
    rows = page['items']
    assert not page['next_after'] and len(rows) == len({row['id'] for row in rows}) == 8, page
    assert all(row['shipment_id'] == shipment_id and not row['archived']
               and row['currency'] == row['invoice_currency'] == 'RUB' for row in rows), rows
    totals = {}
    for direction in ['income', 'expense']:
        amounts = [row['total_minor'] for row in rows if row['direction'] == direction]
        assert len(amounts) == 4, rows
        totals[direction] = sum(amounts)
    assert totals == {'income': 3_660_000, 'expense': 3_060_000}, totals
    assert totals['income'] - totals['expense'] == 600_000
    return {row['id']: (row['direction'], row['label_id'], row['counterparty_id'],
                        row['total_minor']) for row in rows}


def party(identifier):
    return {
        'id': identifier, 'name': 'Контрагент', 'revision': 1, 'archived': False,
        'roles': [], 'own_company': False, 'contacts': [], 'legal_name': None,
        'country_code': 'RU', 'tax_id': None, 'registration_id': None, 'legal_address': None,
    }


def run(build):
    commands, imports = [], []
    errors = SimpleQueue()

    def handle(path, data, authorization):
        try:
            return dispatch(path, data, authorization)
        except Exception as error:
            # Передаём ошибку из HTTP-потока в основной поток теста.
            print(path, error, flush=True)
            errors.put(error)
            return 500, {'error': 'smoke', 'message': str(error)}

    def dispatch(path, data, authorization):
        if path == '/token':
            return 200, {'access_token': service_token}
        body = json.loads(data) if data else {}
        if path == '/api/organizations/employees/list':
            return 200, {'items': [{'subject': 'author', 'display_name': 'Менеджер'}]}
        if path == '/api/v1/counterparties/get':
            return 200, {'counterparty': party(body['id'])}
        if path == '/api/v1/counterparties/get-batch':
            ids = body['ids']
            assert 1 <= len(ids) == len(set(ids)) <= 100
            assert authorization == 'Bearer ' + token
            return 200, {'items': [{'id': i, 'name': 'Контрагент', 'archived': False}
                                   for i in reversed(ids)]}
        if path == '/api/internal/v1/events/publish':
            return 200, {'accepted': True}

        # Проксируем запросы Sales с исходным токеном. Ошибка реального API
        # завершает тест даже при последующей успешной доставке.
        port = logistics if path == ENSURE else finance
        result = post(port, path, data, authorization.removeprefix('Bearer '))
        if path == ENSURE:
            commands.append((body, result['shipment']['id']))
        if path == IMPORT:
            assert result['imported'], result
            imports.append(body)
            if len(imports) == 1:
                before.update(snapshot(logistics, finance, commands[0][1], token))
                return 503, {'error': 'unavailable', 'message': 'Ответ Finance потерян'}
        return 200, result

    before = {}
    with environment(build, PERMISSIONS, handle) as (start, make_token, issuer):
        token = make_token('author', PERMISSIONS)
        service_token = make_token('service-account-sales', [
            'shipments.ensure_created', 'finance.import_service_charges',
        ], 'sales-dispatcher')
        references = {'client-counterparties-base-url': issuer, 'client-organizations-base-url': issuer}
        logistics = start('logistics', overrides=references)
        finance = start('finance', overrides={
            **references, 'client-logistics-base-url': f'http://127.0.0.1:{logistics}',
        })
        sales = start('sales', overrides={
            **references, 'client-logistics-base-url': issuer, 'client-finance-base-url': issuer,
            'client-notifications-base-url': issuer, 'dispatcher-enabled': True,
            'dispatcher-token-url': issuer + '/token', 'dispatcher-client-secret': 'smoke',
        })
        command, proposal = prepare(sales, finance, token)
        create = INQUIRIES + 'create-shipment'
        post(sales, create, command, token)
        deadline = time.monotonic() + 30
        while True:
            if not errors.empty():
                raise errors.get()
            item = post(sales, INQUIRIES + 'get', {'id': command['id']}, token)['item']
            if not item['converting']:
                break
            assert time.monotonic() < deadline, (item, len(commands), len(imports))
            time.sleep(0.1)
        assert not item.get('conversion_error'), item
        assert post(sales, create, command, token)['item'] == item
        assert len(commands) == len(imports) == 2, (len(commands), len(imports))
        assert commands[0] == commands[1] and imports[0] == imports[1]
        request, shipment_id = commands[0]
        assert request['source'] == {'type': 'sales.inquiry', 'id': command['id']}
        assert shipment_id == item['shipment_id']
        assert imports[0]['source'] == {'type': 'sales.proposal', 'id': proposal['id'], 'revision': 3}
        assert before == {
            row['id']: (row['direction'], row['label_id'], row['counterparty_id'], row['price_minor'])
            for row in imports[0]['items']
        }
        after = snapshot(logistics, finance, shipment_id, token)
        assert before == after, (before, after)
        print(f'OK: поставка {shipment_id}, две доставки, те же 8 начислений RUB, '
              '4 дохода (3660000) − 4 расхода (3060000) = 600000 коп.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build-dir', type=Path, required=True)
    run(parser.parse_args().build_dir.resolve())
