"""ЖД-детали принадлежат перевозке, справочник канонизирует станции."""

from uuid import uuid4
import pytest
from conftest import railway_station_id
from test_transportations import route_segment


@pytest.fixture
def stations(railway_stations):
    railway_stations.add('000001', 'Тестовая станция отправления', 'RU')
    railway_stations.add('000002', 'Тестовая станция назначения', 'RU')
    return railway_stations


async def create_rail(api, shipments, mode='rail'):
    stage = route_segment(mode)
    shipment = await shipments.create([stage])
    created = await api.post(
        '/api/v1/transportations/create',
        {
            'id': str(uuid4()),
            'shipment_id': shipment['id'],
            'type': 'rail',
            'hazardous': False,
        },
    )
    return created['transportation'], stage


def details():
    return {
        'origin_station': {'id': '34996a7f-8d2d-1d6c-d1ec-75950190cc6d', 'esr_code': '000001', 'name': 'Чужое название', 'country_code': 'CN'},
        'destination_station': {
            'id': '3e13ac6a-1d4d-9602-deaa-922533ff8fe2', 'esr_code': '000002',
            'name': 'Чужое название',
            'country_code': 'CN',
        },
        'etd': '2020-01-01',
        'eta': '2020-01-04',
        'departure_date': '2020-01-02',
        'arrival_date': '2020-01-03',
        'unloading_date': '2020-01-04',
    }


@pytest.mark.parametrize('mode', ['rail', 'international_rail'])
async def test_rail_roundtrip_and_directory(api, shipments, stations, pgsql, mode):
    transportation, stage = await create_rail(api, shipments, mode)
    saved = (
        await api.post(
            '/api/v1/transportation-routes/set',
            {
                'transportation_id': transportation['id'],
                'expected_revision': 1,
                'route_segments': [{**stage, 'rail': details()}],
            },
        )
    )['transportation']
    rail = saved['route_segments'][0]['rail']
    assert rail['origin_station'] == {
        'id': '34996a7f-8d2d-1d6c-d1ec-75950190cc6d', 'esr_code': '000001',
        'name': 'Тестовая станция отправления',
        'country_code': 'RU',
    }
    assert rail['unloading_date'] == '2020-01-04'
    assert 'origin' not in saved['route_segments'][0]
    assert 'destination' not in saved['route_segments'][0]
    cursor = pgsql['db_1'].cursor()
    cursor.execute(
        'SELECT jsonb_array_elements(route_segments) FROM transportations WHERE id = %s', (transportation['id'],)
    )
    stored = cursor.fetchone()[0]
    assert 'origin' not in stored and 'destination' not in stored
    fetched = (
        await api.post('/api/v1/transportations/get', {'transportation_id': transportation['id']})
    )['transportation']
    assert fetched == saved
    removed = await shipments.set_route(transportation['shipment_id'], [], expected=409)
    assert removed['error'] == 'route_segment_in_use'
    history = await api.post(
        '/api/v1/transportations/history', {'transportation_id': transportation['id']}
    )
    assert history['items'][0]['route_segments'][0]['rail'] == rail


@pytest.mark.parametrize(
    'change',
    [
        {'eta': '2019-12-31'},
        {'departure_date': '9999-01-01'},
        {'arrival_date': '2020-01-01'},
        {'unloading_date': '2020-01-02'},
        {'etd': '1111-01-01'},
        {'eta': '2020-02-30'},
        {'origin_station': {'id': 'fc7c3eef-99bb-23e0-fbd8-462cd2389687', 'esr_code': '999999', 'name': 'Неизвестная', 'country_code': 'RU'}},
    ],
)
async def test_rejected_details_do_not_change_revision(api, shipments, stations, change):
    transportation, stage = await create_rail(api, shipments)
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': transportation['id'],
            'expected_revision': 1,
            'route_segments': [{**stage, 'rail': {**details(), **change}}],
        },
        expected=400,
    )
    fetched = (
        await api.post('/api/v1/transportations/get', {'transportation_id': transportation['id']})
    )['transportation']
    assert fetched['revision'] == 1
    assert 'rail' not in fetched['route_segments'][0]


async def test_rail_details_reject_non_rail_stage(api, shipments, stations):
    transportation, stage = await create_rail(api, shipments, 'sea')
    await api.post(
        '/api/v1/transportation-routes/set',
        {
            'transportation_id': transportation['id'],
            'expected_revision': 1,
            'route_segments': [{**stage, 'rail': details()}],
        },
        expected=400,
    )


async def test_archiving_keeps_existing_rail_details(api, shipments, stations):
    transportation, stage = await create_rail(api, shipments)
    saved = (
        await api.post(
            '/api/v1/transportation-routes/set',
            {
                'transportation_id': transportation['id'],
                'expected_revision': 1,
                'route_segments': [{**stage, 'rail': details()}],
            },
        )
    )['transportation']
    stations.archive(railway_station_id('000001'))
    unchanged = (
        await api.post(
            '/api/v1/transportation-routes/set',
            {
                'transportation_id': transportation['id'],
                'expected_revision': saved['revision'],
                'route_segments': [{**stage, 'rail': saved['route_segments'][0]['rail']}],
            },
        )
    )['transportation']
    assert unchanged['route_segments'][0]['rail'] == saved['route_segments'][0]['rail']


async def test_station_dependency_failure_does_not_change_route(api, shipments, mockserver):
    transportation, stage = await create_rail(api, shipments)
    @mockserver.handler('/api/v1/railway-stations/get-batch')
    def unavailable(request):
        return mockserver.make_response(status=503)
    result = await api.post('/api/v1/transportation-routes/set', {
        'transportation_id': transportation['id'], 'expected_revision': 1,
        'route_segments': [{**stage, 'rail': details()}],
    }, expected=503)
    assert result['error'] == 'dependency_unavailable'
    current = await api.post('/api/v1/transportations/get', {'transportation_id': transportation['id']})
    assert current['transportation']['revision'] == 1
