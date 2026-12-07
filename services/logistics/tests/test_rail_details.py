"""ЖД-детали — данные перевозки по участку, справочник канонизирует станции."""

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


async def save(api, transportation, stage, revision=1, expected=200, **data):
    body = {
        'transportation_id': transportation['id'],
        'expected_revision': revision,
        'route_segment_id': stage['id'],
        **data,
    }
    return await api.post('/api/v1/transportation-routes/save', body, expected=expected)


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
    saved = (await save(api, transportation, stage, rail=details()))['transportation']
    rail = saved['route_segments'][0]['rail']
    assert rail['origin_station'] == {
        'id': '34996a7f-8d2d-1d6c-d1ec-75950190cc6d', 'esr_code': '000001',
        'name': 'Тестовая станция отправления',
        'country_code': 'RU',
    }
    assert rail['unloading_date'] == '2020-01-04'
    cursor = pgsql['logistics'].cursor()
    cursor.execute(
        'SELECT type, data FROM route_segment_executions WHERE transportation_id = %s',
        (transportation['id'],),
    )
    assert cursor.fetchall() == [(mode, {'rail': rail})]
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
    await save(api, transportation, stage, rail={**details(), **change}, expected=400)
    fetched = (
        await api.post('/api/v1/transportations/get', {'transportation_id': transportation['id']})
    )['transportation']
    assert fetched['revision'] == 1
    assert 'rail' not in fetched['route_segments'][0]


async def test_rail_details_reject_non_rail_stage(api, shipments, stations):
    transportation, stage = await create_rail(api, shipments, 'sea')
    rejected = await save(api, transportation, stage, rail=details(), expected=400)
    assert rejected['error'] == 'unexpected_rail_details'


async def test_archiving_keeps_existing_rail_details(api, shipments, stations):
    transportation, stage = await create_rail(api, shipments)
    saved = (await save(api, transportation, stage, rail=details()))['transportation']
    stations.archive(railway_station_id('000001'))
    unchanged = (
        await save(
            api, transportation, stage, saved['revision'], rail=saved['route_segments'][0]['rail']
        )
    )['transportation']
    assert unchanged['route_segments'][0]['rail'] == saved['route_segments'][0]['rail']


async def test_station_dependency_failure_does_not_change_route(api, shipments, mockserver):
    transportation, stage = await create_rail(api, shipments)
    @mockserver.handler('/api/v1/railway-stations/get-batch')
    def unavailable(request):
        return mockserver.make_response(status=503)
    result = await save(api, transportation, stage, rail=details(), expected=503)
    assert result['error'] == 'dependency_unavailable'
    current = await api.post('/api/v1/transportations/get', {'transportation_id': transportation['id']})
    assert current['transportation']['revision'] == 1
