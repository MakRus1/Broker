#!/usr/bin/env python3
"""Изолированный smoke двух реплик Logistics с общим PostgreSQL и тестовым OIDC."""

import argparse
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from smoke_environment import CUSTOMER, USER_PERMISSIONS, environment, post


def run(build):
    with environment(build) as (start, make_token, _):
        replicas = [start('logistics', index) for index in range(2)]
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
