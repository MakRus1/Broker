"""Маршрут, факты и данные перевозки с реальными транзакциями PostgreSQL."""

import json
from uuid import uuid4
import pytest
from conftest import ORGANIZATION

def route_segment(mode='road'):
    return {
        'id': str(uuid4()),
        'mode': mode,
        'origin': {'name': 'Начало', 'country_code': 'RU'},
        'destination': {'name': 'Конец', 'country_code': 'RU'},
    }


async def test_route_actual_and_correction(api, shipments):
    route_segments = [route_segment(), route_segment('rail'), route_segment()]
    _, _, (tid,) = await shipments.planned_transportations(1, route_segments)
    body = {'transportation_id': tid, 'expected_revision': 1, 'route_segments': route_segments}
    result = await api.post('/api/v1/transportation-routes/set', body)
    assert len(result['transportation']['route_segments']) == 3
    actual = {
        'transportation_id': tid,
        'route_segment_id': route_segments[0]['id'],
        'expected_revision': 2,
        'event_kind': 'departure',
        'occurred_at': '2026-10-20T09:00:00+00:00',
    }
    await api.post('/api/v1/transportation-actuals/record', actual)
    await api.post(
        '/api/v1/transportation-actuals/record', {**actual, 'expected_revision': 3}, expected=409
    )
    corrected = await api.post(
        '/api/v1/transportation-actuals/correct',
        {
            **actual,
            'expected_revision': 3,
            'reason': 'Уточнение времени',
            'occurred_at': '2026-10-20T10:00:00+00:00',
        },
    )
    assert corrected['transportation']['revision'] == 4


@pytest.mark.parametrize('mode', ['unknown', 'space'])
async def test_unsupported_transport(api, shipments, mode):
    _, _, (tid,) = await shipments.planned_transportations(1)
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': tid,
            'expected_revision': 1,
            'route_segments': [route_segment(mode)],
        },
        expected=400,
    )


async def test_duplicate_legs_and_invalid_time(api, shipments):
    _, _, (tid,) = await shipments.planned_transportations(1)
    first = route_segment()
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': tid,
            'expected_revision': 1,
            'route_segments': [first, {**first, 'id': first['id'].upper()}],
        },
        expected=400,
    )
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': tid,
            'expected_revision': 1,
            'route_segments': [
                {
                    **first,
                    'planned_departure_at': '2026-10-21T10:00:00+00:00',
                    'planned_arrival_at': '2026-10-21T09:00:00+00:00',
                }
            ],
        },
        expected=400,
    )
    unchanged = await api.post('/api/v1/transportations/get', {'transportation_id': tid})
    assert unchanged['transportation']['revision'] == 1
    assert unchanged['transportation']['route_segments'] == []


@pytest.mark.parametrize(
    'departure,arrival,status',
    [
        ('2026-10-21T12:00:00+03:00', '2026-10-21T09:30:00+00:00', 200),
        ('2026-10-21T09:00:00.500+00:00', '2026-10-21T09:00:00.100+00:00', 400),
        ('2026-10-21t09:00:00z', '2026-10-21T09:00:00+00:00', 200),
    ],
)
async def test_route_timezones_and_fractions(api, shipments, departure, arrival, status):
    stage = route_segment()
    _, _, (tid,) = await shipments.planned_transportations(1, [stage])
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': tid,
            'expected_revision': 1,
            'route_segments': [
                {**stage, 'planned_departure_at': departure, 'planned_arrival_at': arrival}
            ],
        },
        expected=status,
    )


async def test_filtered_pagination_loads_all_route_segments(api, shipments):
    stage = route_segment('sea')
    shipment, item, (tid, *_) = await shipments.planned_transportations(5, [stage])
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': tid,
            'expected_revision': 1,
            'route_segments': [stage],
        },
    )
    listed = await api.post(
        '/api/v1/transportations/list',
        {
            'limit': 100,
            'filters': [
                {'field': 'shipment_id', 'values': [shipment['id']]},
                {'field': 'item_id', 'values': [item['id']]},
            ],
        },
    )
    assert len(listed['items']) == 5
    assert all(
        'number' not in item and 'container_number' not in item for item in listed['items']
    )
    selected = next(value for value in listed['items'] if value['id'] == tid)
    assert selected['revision'] == 2
    assert len(selected['route_segments']) == 1
    assert selected['route_segments'][0]['mode'] == 'sea'
    last = listed['items'][-1]['id']
    assert (await api.post('/api/v1/transportations/list', {'after': last}))['items'] == []


async def test_history_snapshots_pagination_and_access(api, shipments):
    route = route_segment('pickup')
    _, _, (identifier,) = await shipments.planned_transportations(1, [route])
    history_request = {'transportation_id': identifier}
    await api.post(
        '/api/v1/transportation-routes/set',
        {'transportation_id': identifier, 'expected_revision': 1, 'route_segments': [route]},
    )
    actual = {
        'transportation_id': identifier,
        'route_segment_id': route['id'],
        'expected_revision': 2,
        'event_kind': 'departure',
        'occurred_at': '2026-10-21T10:00:00+00:00',
    }
    await api.post('/api/v1/transportation-actuals/record', actual)
    await api.post(
        '/api/v1/transportation-actuals/correct',
        {
            **actual,
            'expected_revision': 3,
            'occurred_at': '2026-10-21T11:00:00+00:00',
            'reason': 'Уточнено по данным терминала',
        },
    )
    latest = (await api.post('/api/v1/transportations/history', {**history_request, 'limit': 2}))[
        'items'
    ]
    assert [item['action'] for item in latest] == ['correct_actual', 'record_actual']
    assert [item['revision'] for item in latest] == [4, 3]
    assert latest[0]['actor_name'] == 'author'
    assert latest[0]['reason'] == 'Уточнено по данным терминала'
    assert latest[0]['event_kind'] == 'departure'
    assert latest[0]['route_segments'][0]['actual_departure_at'] == '2026-10-21T11:00:00+00:00'
    assert latest[1]['route_segments'][0]['actual_departure_at'] == '2026-10-21T10:00:00+00:00'
    earlier = (
        await api.post(
            '/api/v1/transportations/history', {**history_request, 'before': latest[-1]['id']}
        )
    )['items']
    assert [item['action'] for item in earlier] == ['set_route', 'create_transportation']
    await api.post('/api/v1/transportations/history', history_request, user='other', expected=404)
    await api.post(
        '/api/v1/transportations/history',
        history_request,
        roles=['transportations.write'],
        expected=403,
    )
    await api.post(
        '/api/v1/transportations/history', {'transportation_id': str(uuid4())}, expected=404
    )


async def test_history_read_permission_does_not_grant_writes(api, shipments):
    _, _, (identifier,) = await shipments.planned_transportations(1)
    result = await api.post(
        '/api/v1/transportations/history',
        {'transportation_id': identifier},
        roles=['transportations.read', 'transport_locations.read'],
    )
    assert [item['action'] for item in result['items']] == ['create_transportation']
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': identifier,
            'expected_revision': 1,
            'route_segments': [route_segment()],
        },
        roles=['transportations.read', 'transport_locations.read'],
        expected=403,
    )


async def test_actual_container_iso_code_roundtrip_and_validation(api, shipments):
    create = '/api/v1/transportations/create'
    update = '/api/v1/transportations/update'
    body = {
        'id': str(uuid4()), 'shipment_id': (await shipments.create())['id'], 'type': 'container',
        'hazardous': False, 'container_type_code': '40HC', 'container_iso_code': '45G1',
    }
    invalid = await api.post(create, {**body, 'container_iso_code': '22G1'}, expected=400)
    assert invalid['error'] == 'invalid_container_iso_code'
    invalid = await api.post(create, {**body, 'container_type_code': 'OTHER'}, expected=400)
    assert invalid['error'] == 'invalid_container_type'
    created = (await api.post(create, body))['transportation']
    assert created['container_iso_code'] == '45G1'
    assert (await api.post(create, body))['transportation'] == created

    change = {
        'transportation_id': body['id'], 'expected_revision': 1,
        'type': 'container', 'hazardous': True, 'container_type_code': '40HC',
    }
    saved = (await api.post(update, change))['transportation']
    assert saved['container_iso_code'] == '45G1'
    saved = (await api.post(
        update, {**change, 'expected_revision': 2, 'container_iso_code': None},
    ))['transportation']
    assert 'container_iso_code' not in saved
    listed = await api.post('/api/v1/transportations/list', {
        'filters': [{'field': 'shipment_id', 'values': [body['shipment_id']]}],
    })
    assert 'container_iso_code' not in listed['items'][0]


async def test_existing_plan_group_outside_catalog_can_be_kept(api, shipments, pgsql):
    # Тип контейнера мог уйти из справочника после того, как позицию запланировали.
    shipment = await shipments.create()
    with pgsql['db_1'].cursor() as cursor:
        cursor.execute(
            "INSERT INTO shipment_items (organization_id, shipment_id, container_type_code, "
            "container_ownership, planned_quantity) VALUES (%s, %s, 'LEGACY', 'COC', 1) "
            "RETURNING id::text, revision",
            (ORGANIZATION, shipment['id']),
        )
        identifier, revision = cursor.fetchone()
    created = await shipments.create_transportations({'id': identifier, 'revision': revision}, 1)
    saved = (await api.post('/api/v1/transportations/update', {
        'transportation_id': created['transportation_ids'][0], 'expected_revision': 1, 'type': 'container',
        'hazardous': True, 'container_type_code': 'LEGACY', 'container_ownership': 'COC',
    }))['transportation']
    assert saved['container_type_code'] == 'LEGACY'
    assert 'container_iso_code' not in saved


async def test_shipment_route_progress_counts_only_current_legs(api, shipments, pgsql):
    shipment, _, (first, second, third) = await shipments.planned_transportations(3)
    road, sea = str(uuid4()), str(uuid4())
    with pgsql['db_1'].cursor() as cursor:
        for transportation, stages in [
            (first, [{'id': road, 'mode': 'international_road',
                      'actual_departure_at': '2026-11-25T08:00:00Z',
                      'international_road': {'unloading_date': '2026-11-26'}}]),
            (second, [{'id': road, 'mode': 'international_road',
                       'actual_departure_at': '2026-11-25T08:00:00Z'},
                      {'id': sea, 'mode': 'sea', 'actual_arrival_at': '2026-11-26T08:00:00Z'}]),
            (third, [{'id': road, 'mode': 'international_road',
                      'international_road': {'departure_date': '2026-11-25'}}]),
        ]:
            cursor.execute('UPDATE transportations SET route_segments = %s::jsonb WHERE id = %s',
                           (json.dumps(stages), transportation))
    path = '/api/v1/transportations/shipment-route-progress'
    query = {'shipment_id': shipment['id']}
    result = await api.post(path, query, roles=['transportations.read', 'transport_locations.read'])
    assert result == {'total': 3, 'current': [{'route_segment_id': road, 'quantity': 1}]}
    assert await api.post(path, query, user='other', roles=['transportations.read', 'transport_locations.read']) == {
        'total': 0, 'current': [],
    }
    await api.post(path, query, roles=['shipments.read'], expected=403)
