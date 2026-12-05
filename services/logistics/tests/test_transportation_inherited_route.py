"""Структура маршрута принадлежит поставке; поля и факты — конкретной перевозке."""

import asyncio
import json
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


async def test_live_route_reorder_and_terms_keep_local_data(api, shipments):
    shipment, _, (first, second) = await shipments.planned_transportations(2)
    road, pickup = route_segment('international_road'), route_segment('pickup')
    await shipments.set_route(shipment['id'], [road, pickup], incoterms='FOB')
    edited = await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': first,
            'expected_revision': 1,
            'route_segments': [road, pickup],
        },
    )
    assert edited['transportation']['revision'] == 2
    await api.post(
        '/api/v1/transportation-actuals/record',
        {
            'transportation_id': first,
            'expected_revision': 2,
            'route_segment_id': road['id'],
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
            assert actual['route_segments'][2]['actual_departure_at'] == '2026-10-20T09:00:00+00:00'
            assert actual['route_segments'][0]['origin']['name'] == 'Начало'
        else:
            assert 'origin' not in actual['route_segments'][0]
    # Участок с фактом первой перевозки нельзя убрать; участок без данных — можно.
    removed = await shipments.set_route(shipment['id'], [pickup, rail], expected=409)
    assert removed['error'] == 'route_segment_in_use'
    await shipments.set_route(shipment['id'], [pickup, road])


async def test_structure_cannot_be_changed_in_transportation(api, shipments):
    stage = route_segment('sea')
    shipment, _, (identifier,) = await shipments.planned_transportations(1, [stage])
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': identifier,
            'expected_revision': 1,
            'route_segments': [{**stage, 'mode': 'road'}],
        },
        expected=409,
    )
    # Отклонённая запись не занимает участок.
    await shipments.set_route(shipment['id'], [])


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


async def test_update_details_and_route_in_one_revision(api, shipments):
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
        'route_segments': [stage],
    }
    saved = (await api.post('/api/v1/transportations/update', update))['transportation']
    assert saved['revision'] == actual['revision'] + 1
    assert saved['container_number'] == 'CSQU3054383'
    assert saved['hazardous'] is True
    assert saved['route_segments'][0]['origin'] == stage['origin']
    assert saved['route_segments'][0]['actual_departure_at'] == '2026-10-20T09:00:00+00:00'
    await api.post('/api/v1/transportations/update', update, expected=409)
    loaded = (await api.post('/api/v1/transportations/get', {'transportation_id': created['id']}))['transportation']
    assert loaded == saved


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
    if path.endswith('/set'):
        change['route_segments'] = [stage]
    elif path.endswith('/update'):
        change.update(type='container', hazardous=True, route_segments=[stage])
    else:
        change.update(
            route_segment_id=stage['id'], event_kind='departure',
            occurred_at='2026-10-20T09:00:00+00:00',
        )
    return change


WRITES = [
    '/api/v1/transportation-routes/set',
    '/api/v1/transportation-actuals/record',
    '/api/v1/transportations/update',
]


@pytest.mark.parametrize('path', WRITES)
async def test_competing_route_writes_commit_one_revision(api, shipments, path):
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


@pytest.mark.parametrize('path', WRITES)
async def test_segment_removal_and_route_write_never_both_succeed(api, shipments, path):
    # Запись перевозки держит FOR SHARE на поставке и сверяет её редакцию; правка поставки
    # под FOR UPDATE видит закоммиченные данные. Какой бы ни была очерёдность, участок
    # с данными перевозки не исчезает из маршрута.
    for _ in range(10):
        stage = route_segment('road')
        shipment, _, (identifier,) = await shipments.planned_transportations(1, [stage])
        removal = {
            'shipment_id': shipment['id'], 'expected_revision': shipment['revision'],
            'route_segments': [],
        }
        written, removed = await asyncio.gather(
            api.post(path, route_write(path, identifier, stage), expected=(200, 409)),
            api.post('/api/v1/shipments/update', removal, expected=(200, 409)),
        )
        assert not ('transportation' in written and 'shipment' in removed)
        if 'shipment' in removed:
            assert written['error'] in ('shipment_revision_conflict', 'inherited_route')
        else:
            assert removed['error'] == 'route_segment_in_use'


async def test_concurrent_manual_create_with_same_id(api, shipments):
    stage = route_segment('road')
    shipment = (await shipments.create([stage]))['id']
    body = {
        'id': str(uuid4()), 'shipment_id': shipment, 'type': 'container',
        'hazardous': False, 'route_segments': [stage],
    }
    path = '/api/v1/transportations/create'
    first, second = await asyncio.gather(api.post(path, body), api.post(path, body))
    assert first == second
    conflict = await api.post(path, {**body, 'hazardous': True}, expected=409)
    assert conflict['error'] == 'idempotency_conflict'


async def test_full_route_write_keeps_historical_documents(api, shipments, pgsql):
    stage = route_segment('road')
    shipment = (await shipments.create([stage]))['id']
    created = (await api.post('/api/v1/transportations/create', {
        'id': str(uuid4()), 'shipment_id': shipment, 'type': 'container', 'hazardous': False,
    }))['transportation']
    historical = {
        'id': str(uuid4()), 'mode': 'sea', 'inherited': False,
        'contractor_id': str(uuid4()), 'sea': {'vessel': 'Историческое судно'},
        'plan': {'origin_name': 'Исторический порт'},
    }
    with pgsql['db_1'].cursor() as cursor:
        cursor.execute('UPDATE transportations SET route_segments=%s::jsonb WHERE id=%s',
                       (json.dumps([historical]), created['id']))
    saved = (await api.post('/api/v1/transportations/update', {
        'transportation_id': created['id'], 'expected_revision': 1,
        'type': 'container', 'hazardous': True, 'route_segments': [stage],
    }))['transportation']
    assert saved['route_segments'][-1] == historical
    await api.post('/api/v1/transportation-actuals/record', {
        'transportation_id': created['id'], 'expected_revision': 2,
        'route_segment_id': stage['id'], 'event_kind': 'departure',
        'occurred_at': '2026-10-20T09:00:00+00:00',
    })
    loaded = (await api.post('/api/v1/transportations/get', {'transportation_id': created['id']}))['transportation']
    assert loaded['route_segments'][-1] == historical
