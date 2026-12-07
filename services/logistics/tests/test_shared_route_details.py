"""Море, авиа и план берутся из участка поставки; у перевозки только свои данные по участку."""

from uuid import uuid4
import pytest
from test_transportations import route_segment


async def create_transportation(api, shipment):
    return (
        await api.post(
            '/api/v1/transportations/create',
            {'id': str(uuid4()), 'shipment_id': shipment, 'type': 'container', 'hazardous': False},
        )
    )['transportation']


def stored_executions(pgsql, transportation_id):
    with pgsql['logistics'].cursor() as cursor:
        cursor.execute(
            'SELECT data FROM route_segment_executions WHERE transportation_id = %s',
            (transportation_id,),
        )
        return [row[0] for row in cursor.fetchall()]


@pytest.mark.parametrize('mode', ['sea', 'air'])
async def test_live_shared_details(api, shipments, route_locations, pgsql, mode):
    stage = route_segment(mode)
    date_field = 'sea' if mode == 'sea' else 'air'
    kind = 'sea_port' if mode == 'sea' else 'airport'
    location = route_locations.add(kind, 'Общий пункт', 'RU', 'TEST')
    stage[date_field] = {
        'eta': '2030-01-01',
        ('pol' if mode == 'sea' else 'origin_airport'): location,
    }
    stage[date_field]['documents'] = [
        {'number': 'DOC-42'},
    ]
    if mode == 'sea':
        stage['sea']['booking'] = {'number': 'BKG-42', 'status': 'confirmed'}
    shipment = (await shipments.create([stage]))['id']
    ids = []
    for _ in range(2):
        result = await create_transportation(api, shipment)
        ids.append(result['id'])
        assert result['route_segments'][0][date_field] == stage[date_field]
    stage[date_field]['eta'] = '2030-01-02'
    stage[date_field]['documents'][0]['number'] = 'DOC-43'
    await shipments.set_route(shipment, [stage])
    for id in ids:
        value = (await api.post('/api/v1/transportations/get', {'transportation_id': id}))[
            'transportation'
        ]
        assert value['route_segments'][0][date_field] == stage[date_field]
        assert value['revision'] == 1
    owned = await api.post(
        '/api/v1/transportation-actuals/record',
        {
            'transportation_id': ids[0],
            'expected_revision': 1,
            'route_segment_id': stage['id'],
            'event_kind': 'departure',
            'occurred_at': '2020-01-01T00:00:00+00:00',
        },
        expected=400,
    )
    assert owned['error'] == 'shipment_route_owned'
    contractor = str(uuid4())
    result = await shipments.save_segment(ids[0], stage['id'], contractor_id=contractor)
    assert result['route_segments'][0][date_field] == stage[date_field]
    assert stored_executions(pgsql, ids[0]) == [{'contractor_id': contractor}]

    del stage[date_field]
    await shipments.set_route(shipment, [stage])
    fetched = (await api.post('/api/v1/transportations/get', {'transportation_id': ids[0]}))[
        'transportation'
    ]['route_segments'][0]
    assert fetched == {'id': stage['id'], 'mode': mode, 'contractor_id': contractor}


@pytest.mark.parametrize('mode', ['international_road', 'road', 'rail', 'pickup'])
async def test_plan_is_live_and_not_stored_in_execution(api, shipments, pgsql, mode):
    stage = route_segment(mode)
    stage['plan'] = {'origin_name': 'Роттердам', 'destination_name': 'Москва',
                     'departure_date': '2030-01-10', 'arrival_date': '2030-01-15'}
    shipment = (await shipments.create([stage]))['id']
    created = await create_transportation(api, shipment)
    assert created['route_segments'][0]['plan'] == stage['plan']
    contractor = str(uuid4())
    changed = await shipments.save_segment(created['id'], stage['id'], contractor_id=contractor)
    assert changed['route_segments'][0]['plan'] == stage['plan']
    assert stored_executions(pgsql, created['id']) == [{'contractor_id': contractor}]
    stage['plan']['destination_name'] = 'Казань'
    await shipments.set_route(shipment, [stage])
    fetched = (await api.post('/api/v1/transportations/get', {'transportation_id': created['id']}))['transportation']
    assert fetched['route_segments'][0]['plan'] == stage['plan']
    assert fetched['route_segments'][0]['contractor_id'] == contractor


async def test_sea_unloading_is_a_fact_of_each_transportation(api, shipments):
    stage = route_segment('sea')
    stage['sea'] = {'vessel': 'Shared vessel', 'voyage': '42', 'eta': '2020-01-01'}
    shipment = (await shipments.create([stage]))['id']
    dates = {}
    for date in ('2020-01-02', '2020-01-03'):
        created = await create_transportation(api, shipment)
        future = await shipments.save_segment(
            created['id'], stage['id'], sea_unloading_date='9999-01-01', expected=400
        )
        assert future['error'] == 'invalid_sea_unloading_date'
        saved = await shipments.save_segment(created['id'], stage['id'], sea_unloading_date=date)
        assert saved['route_segments'][0]['sea_unloading_date'] == date
        assert saved['route_segments'][0]['sea'] == stage['sea']
        dates[created['id']] = date

    stage['sea']['eta'] = '2020-01-02'
    await shipments.set_route(shipment, [stage])
    listed = (await api.post('/api/v1/transportations/list', {
        'filters': [{'field': 'shipment_id', 'values': [shipment]}],
    }))['items']
    assert {item['id']: item['route_segments'][0]['sea_unloading_date'] for item in listed} == dates
    assert all(item['route_segments'][0]['sea'] == stage['sea'] for item in listed)

    first, second = listed
    cleared = await shipments.save_segment(first['id'], stage['id'])
    assert 'sea_unloading_date' not in cleared['route_segments'][0]
    other = (await api.post('/api/v1/transportations/get', {
        'transportation_id': second['id'],
    }))['transportation']
    assert other['route_segments'][0]['sea_unloading_date'] == dates[second['id']]
