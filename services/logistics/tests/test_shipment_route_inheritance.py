"""Поставка защищает участки, на которых у перевозок есть свои данные."""

import pytest
from test_transportations import route_segment


async def fill_segment(api, identifier, route, used):
    """Записывает данные перевозки на участок used; остальные участки остаются пустыми."""
    segments = [
        segment if segment['id'] == used['id'] else {'id': segment['id'], 'mode': segment['mode']}
        for segment in route
    ]
    await api.post(
        '/api/v1/transportation-routes/set',
        {'transportation_id': identifier, 'expected_revision': 1, 'route_segments': segments},
    )


@pytest.mark.parametrize('change', ['remove', 'type', 'reorder'])
async def test_used_stage_cannot_be_removed_or_retyped(api, shipments, change):
    road, sea = route_segment('road'), route_segment('sea')
    shipment, _, (identifier,) = await shipments.planned_transportations(1, [road, sea])
    await fill_segment(api, identifier, [road, sea], road)
    changed = {
        'remove': [sea],
        'type': [{**road, 'mode': 'rail'}, sea],
        'reorder': [sea, road],
    }[change]
    response = await shipments.set_route(
        shipment['id'], changed, expected=200 if change == 'reorder' else 409
    )
    if change != 'reorder':
        assert response['error'] == 'route_segment_in_use'


async def test_stage_without_transportation_data_can_be_removed(api, shipments):
    road, sea = route_segment('road'), route_segment('sea')
    shipment, _, (identifier,) = await shipments.planned_transportations(1, [road, sea])
    await fill_segment(api, identifier, [road, sea], road)
    updated = await shipments.set_route(shipment['id'], [road])
    assert [segment['id'] for segment in updated['route_segments']] == [road['id']]
    current = (await api.post(
        '/api/v1/transportations/get', {'transportation_id': identifier},
    ))['transportation']
    assert [segment['id'] for segment in current['route_segments']] == [road['id']]


async def test_other_organization_data_does_not_protect_stage(api, shipments):
    # Участок защищают только перевозки той же поставки той же организации.
    road = route_segment('road')
    shipment, _, (identifier,) = await shipments.planned_transportations(1, [road])
    await fill_segment(api, identifier, [road], road)
    other = await shipments.create([road], user='other')
    await api.post(
        '/api/v1/shipments/update',
        {'shipment_id': other['id'], 'expected_revision': other['revision'], 'route_segments': []},
        user='other',
    )
