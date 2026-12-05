"""Типизированные ЖД-детали сохраняются на границе браузерного BFF."""

from uuid import uuid4
from test_proxy import TRANSPORTATION


async def test_railway_station_search(browser, mockserver):
    await browser.sign_in()
    station = {'id': '34996a7f-8d2d-1d6c-d1ec-75950190cc6d', 'esr_code': '000001', 'name': 'Тестовая станция', 'country_code': 'RU'}

    @mockserver.json_handler('/api/v1/railway-stations/search')
    def search(request):
        assert request.json == {'query': '000001'}
        assert request.headers['Authorization'].startswith('Bearer ')
        return {'items': [station]}

    response = await browser.post('/api/geography/railway-stations', {'query': '000001'})
    assert response.status == 200, response.text
    assert response.json() == {'items': [station]}


async def test_rail_route_roundtrip(browser, mockserver):
    await browser.sign_in()
    stage = {
        'id': str(uuid4()),
        'mode': 'international_rail',
        'rail': {
            'origin_station': {'id': '34996a7f-8d2d-1d6c-d1ec-75950190cc6d', 'esr_code': '000001', 'name': 'Тестовая', 'country_code': 'RU'},
            'etd': '2020-01-01',
            'eta': '2020-01-05',
            'departure_date': '2020-01-02',
            'arrival_date': '2020-01-03',
            'unloading_date': '2020-01-04',
        },
    }
    body = {
        'transportation_id': TRANSPORTATION['id'],
        'route_segment_id': stage['id'],
        'expected_revision': 1,
        **{key: value for key, value in stage.items() if key not in ('id', 'mode')},
    }

    @mockserver.json_handler('/api/v1/transportation-routes/save')
    def save(request):
        assert request.json == body
        return {'transportation': {**TRANSPORTATION, 'route_segments': [stage]}}

    response = await browser.post('/api/v1/transportation-routes/save', body)
    assert response.status == 200, response.text
    assert response.json()['transportation']['route_segments'][0]['rail'] == stage['rail']


async def test_road_details_roundtrip(browser, mockserver):
    await browser.sign_in()
    stage = {
        'id': str(uuid4()),
        'mode': 'international_road',
        'international_road': {
            'vehicle_number': 'А123ВС',
            'trailer_number': 'АА1234',
            'cmr_number': '12',
            'departure_date': '2020-01-01',
        },
    }
    body = {
        'transportation_id': TRANSPORTATION['id'],
        'route_segment_id': stage['id'],
        'expected_revision': 1,
        **{key: value for key, value in stage.items() if key not in ('id', 'mode')},
    }

    @mockserver.json_handler('/api/v1/transportation-routes/save')
    def save(request):
        assert request.json == body
        return {'transportation': {**TRANSPORTATION, 'route_segments': [stage]}}

    response = await browser.post('/api/v1/transportation-routes/save', body)
    assert response.status == 200, response.text
    assert response.json()['transportation']['route_segments'] == [stage]
