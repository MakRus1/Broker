"""Участки маршрута принадлежат поставке; данные и факты по ним — конкретной перевозке."""

import asyncio
from uuid import uuid4
import pytest
from test_transportations import route_segment


@pytest.mark.parametrize(
    'kind', ['consolidated', 'container', 'air', 'oversized', 'rail', 'vessel']
)
async def test_manual_creation_and_replay(api, shipments, kind):
    stages = [route_segment('sea'), route_segment('pickup')]
    shipment = await shipments.create(stages, incoterms='FOB', loading='FCL', carriage_terms='FIFO')
    body = {'id': str(uuid4()), 'shipment_id': shipment['id'], 'type': kind, 'hazardous': True}
    created = (await api.post('/api/v1/transportations/create', body))['transportation']
    assert created['type'] == kind
    assert created['hazardous'] is True
    assert created['incoterms'] == 'FOB'
    assert created['loading'] == 'FCL'
    assert created['carriage_terms'] == 'FIFO'
    assert 'item_id' not in created
    assert 'container_type_code' not in created
    assert [stage['id'] for stage in created['route_segments']] == [stage['id'] for stage in stages]
    assert (await api.post('/api/v1/transportations/create', body))['transportation'] == created
    await api.post('/api/v1/transportations/create', {**body, 'hazardous': False}, expected=409)
    await api.post(
        '/api/v1/transportations/get',
        {'transportation_id': created['id']},
        user='other',
        expected=404,
    )


async def test_create_for_missing_shipment(api):
    body = {'id': str(uuid4()), 'shipment_id': str(uuid4()), 'type': 'container', 'hazardous': False}
    missing = await api.post('/api/v1/transportations/create', body, expected=404)
    assert missing['error'] == 'shipment_not_found'


async def test_route_changes_keep_executions(api, shipments):
    shipment, _, (first, second) = await shipments.planned_transportations(2)
    road, pickup = route_segment('international_road'), route_segment('pickup')
    await shipments.set_route(shipment['id'], [road, pickup], incoterms='FOB')
    edited = await shipments.save_segment(
        first, road['id'], international_road={'vehicle_number': 'A001AA77'}
    )
    assert edited['revision'] == 2
    await api.post(
        '/api/v1/transportation-actuals/record',
        {
            'transportation_id': first,
            'expected_revision': 2,
            'route_segment_id': pickup['id'],
            'event_kind': 'departure',
            'occurred_at': '2026-10-20T09:00:00+00:00',
        },
    )
    rail = route_segment('international_rail')
    await shipments.set_route(shipment['id'], [pickup, rail, road], incoterms='CIF')
    for identifier in [first, second]:
        actual = (await api.post('/api/v1/transportations/get', {'transportation_id': identifier}))[
            'transportation'
        ]
        assert [stage['id'] for stage in actual['route_segments']] == [
            pickup['id'],
            rail['id'],
            road['id'],
        ]
        assert actual['incoterms'] == 'CIF'
        if identifier == first:
            assert actual['route_segments'][0]['actual_departure_at'] == '2026-10-20T09:00:00+00:00'
            assert actual['route_segments'][2]['international_road'] == {'vehicle_number': 'A001AA77'}
        else:
            assert actual['route_segments'] == [
                {'id': pickup['id'], 'mode': 'pickup'},
                {'id': rail['id'], 'mode': 'international_rail'},
                {'id': road['id'], 'mode': 'international_road'},
            ]
    # Участок с данными перевозки нельзя убрать или сменить ему тип; участок без данных — можно.
    removed = await shipments.set_route(shipment['id'], [pickup, rail], expected=409)
    assert removed['error'] == 'route_segment_in_use'
    retyped = await shipments.set_route(
        shipment['id'], [{**pickup, 'mode': 'road'}, rail, road], expected=409
    )
    assert retyped['error'] == 'route_segment_in_use'
    await shipments.set_route(shipment['id'], [pickup, road])


async def test_cleared_execution_frees_segment(api, shipments):
    stage = route_segment('road')
    shipment, _, (identifier,) = await shipments.planned_transportations(1, [stage])
    saved = await shipments.save_segment(identifier, stage['id'], pickup={'driver': 'Иванов'})
    assert saved['route_segments'][0]['pickup'] == {'driver': 'Иванов'}
    await shipments.set_route(shipment['id'], [], expected=409)
    cleared = await shipments.save_segment(identifier, stage['id'], pickup={})
    assert cleared['revision'] == 3
    assert cleared['route_segments'] == [{'id': stage['id'], 'mode': 'road'}]
    await shipments.set_route(shipment['id'], [])
    current = await api.post('/api/v1/transportations/get', {'transportation_id': identifier})
    assert current['transportation']['route_segments'] == []


async def test_update_details_keeps_route_data(api, shipments):
    stage = route_segment('road')
    shipment = (await shipments.create([stage]))['id']
    created = (await api.post('/api/v1/transportations/create', {
        'id': str(uuid4()), 'shipment_id': shipment, 'type': 'container', 'hazardous': False,
    }))['transportation']
    actual = (await api.post('/api/v1/transportation-actuals/record', {
        'transportation_id': created['id'], 'expected_revision': 1,
        'route_segment_id': stage['id'], 'event_kind': 'departure',
        'occurred_at': '2026-10-20T09:00:00+00:00',
    }))['transportation']
    update = {
        'transportation_id': created['id'], 'expected_revision': actual['revision'],
        'type': 'container', 'hazardous': True, 'container_number': 'CSQU3054383',
    }
    await api.post(
        '/api/v1/transportations/update', {**update, 'route_segments': [stage]}, expected=400
    )
    saved = (await api.post('/api/v1/transportations/update', update))['transportation']
    assert saved['revision'] == actual['revision'] + 1
    assert saved['container_number'] == 'CSQU3054383'
    assert saved['hazardous'] is True
    assert saved['route_segments'][0]['actual_departure_at'] == '2026-10-20T09:00:00+00:00'
    await api.post('/api/v1/transportations/update', update, expected=409)
    loaded = (await api.post('/api/v1/transportations/get', {'transportation_id': created['id']}))['transportation']
    assert loaded == saved


async def test_update_details_keeps_facts_and_rejects_old_revision(api, shipments):
    body = {
        'id': str(uuid4()),
        'shipment_id': (await shipments.create())['id'],
        'type': 'container',
        'hazardous': False,
        'container_type_code': '40HC',
        'container_ownership': 'SOC',
    }
    created = (await api.post('/api/v1/transportations/create', body))['transportation']
    update = {
        'transportation_id': created['id'],
        'expected_revision': 1,
        'type': 'air',
        'hazardous': True,
    }
    changed = (await api.post('/api/v1/transportations/update', update))['transportation']
    assert changed['revision'] == 2
    assert changed['type'] == 'air'
    assert changed['hazardous'] is True
    assert 'container_type_code' not in changed
    assert 'container_ownership' not in changed
    history = (
        await api.post('/api/v1/transportations/history', {'transportation_id': created['id']})
    )['items']
    assert [item['action'] for item in history] == ['update_transportation', 'create_transportation']
    assert history[0]['changes'] == [
        {'field': 'type', 'kind': 'code', 'before': ['container'], 'after': ['air']},
        {'field': 'hazardous', 'kind': 'flag', 'before': ['false'], 'after': ['true']},
        {'field': 'container_type_code', 'kind': 'code', 'before': ['40HC'], 'after': []},
        {'field': 'container_ownership', 'kind': 'code', 'before': ['SOC'], 'after': []},
    ]
    # Создание: только заполненные поля карточки, состояния «до» нет.
    assert history[1]['changes'] == [
        {'field': 'type', 'kind': 'code', 'after': ['container']},
        {'field': 'container_type_code', 'kind': 'code', 'after': ['40HC']},
        {'field': 'container_ownership', 'kind': 'code', 'after': ['SOC']},
    ]
    await api.post('/api/v1/transportations/update', update, expected=409)
    await api.post(
        '/api/v1/transportations/update',
        {**update, 'expected_revision': 2, 'container_type_code': '40HC'},
        expected=400,
    )


async def test_failed_actual_does_not_occupy_segment(api, shipments):
    stage = route_segment()
    shipment, _, (identifier,) = await shipments.planned_transportations(1, [stage])
    await api.post(
        '/api/v1/transportation-actuals/correct',
        {
            'transportation_id': identifier,
            'expected_revision': 1,
            'route_segment_id': stage['id'],
            'event_kind': 'departure',
            'occurred_at': '2026-10-20T09:00:00+00:00',
            'reason': 'Нет исправляемого факта',
        },
        expected=409,
    )
    await shipments.set_route(shipment['id'], [])


def route_write(path, identifier, stage):
    change = {'transportation_id': identifier, 'expected_revision': 1}
    if path.endswith('/save'):
        change.update(route_segment_id=stage['id'], pickup={'driver': 'Иванов'})
    elif path.endswith('/update'):
        change.update(type='container', hazardous=True)
    else:
        change.update(
            route_segment_id=stage['id'], event_kind='departure',
            occurred_at='2026-10-20T09:00:00+00:00',
        )
    return change


ROUTE_WRITES = [
    '/api/v1/transportation-routes/save',
    '/api/v1/transportation-actuals/record',
]


@pytest.mark.parametrize('path', [*ROUTE_WRITES, '/api/v1/transportations/update'])
async def test_competing_writes_commit_one_revision(api, shipments, path):
    stage = route_segment('road')
    _, _, (identifier,) = await shipments.planned_transportations(1, [stage])
    change = route_write(path, identifier, stage)
    responses = await asyncio.gather(*(
        api.post(path, change, expected=(200, 409)) for _ in range(2)
    ))
    assert sum('transportation' in response for response in responses) == 1
    current = (await api.post(
        '/api/v1/transportations/get', {'transportation_id': identifier},
    ))['transportation']
    assert current['revision'] == 2


@pytest.mark.parametrize('path', ROUTE_WRITES)
async def test_segment_removal_and_route_write_never_both_succeed(api, shipments, path):
    # Исполнение ссылается на участок внешним ключом: какой бы ни была очерёдность,
    # участок с данными перевозки не исчезает из маршрута.
    for _ in range(10):
        stage = route_segment('road')
        shipment, _, (identifier,) = await shipments.planned_transportations(1, [stage])
        removal = {
            'shipment_id': shipment['id'], 'expected_revision': shipment['revision'],
            'route_segments': [],
        }
        written, removed = await asyncio.gather(
            api.post(path, route_write(path, identifier, stage), expected=(200, 404, 409)),
            api.post('/api/v1/shipments/update', removal, expected=(200, 409)),
        )
        assert not ('transportation' in written and 'shipment' in removed)
        if 'shipment' in removed:
            assert written['error'] in ('route_segment_not_found', 'route_segment_changed')
        else:
            assert removed['error'] == 'route_segment_in_use'


async def test_concurrent_manual_create_with_same_id(api, shipments):
    stage = route_segment('road')
    shipment = (await shipments.create([stage]))['id']
    body = {
        'id': str(uuid4()), 'shipment_id': shipment, 'type': 'container', 'hazardous': False,
    }
    path = '/api/v1/transportations/create'
    first, second = await asyncio.gather(api.post(path, body), api.post(path, body))
    assert first == second
    conflict = await api.post(path, {**body, 'hazardous': True}, expected=409)
    assert conflict['error'] == 'idempotency_conflict'
