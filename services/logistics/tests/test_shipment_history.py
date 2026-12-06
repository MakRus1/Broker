"""История поставки: изменения её полей и плановых позиций в общем формате."""
from uuid import uuid4
from test_shipment_card import creation
from test_shipments import setup_item


def changes(event):
    """Изменения события: поле → (до, после); «до» None — состояние до не известно."""
    return {
        change['field']: (change.get('before'), change.get('after'))
        for change in event['changes']
    }


async def test_history_includes_items_with_shipment_changes(api, shipments):
    shipment, item = await setup_item(shipments, 5)
    await api.post('/api/v1/shipment-items/update', {
        'item_id': item['id'], 'expected_revision': item['revision'], 'planned_quantity': 3,
    })
    current = (await api.post('/api/v1/shipments/get', {'shipment_id': shipment['id']}))['shipment']
    await api.post('/api/v1/shipments/update', {
        'shipment_id': shipment['id'], 'expected_revision': current['revision'],
        'reference': 'Новый',
    })

    history = (await api.post('/api/v1/shipments/history', {'shipment_id': shipment['id']}))['items']
    assert [(event['entity'], event['action']) for event in history] == [
        ('shipment', 'update_shipment'),
        ('shipment_item', 'update_item'),
        ('shipment_item', 'add_item'),
        ('shipment', 'create_shipment'),
    ]
    # Позиции меняют только редакцию плана: у поставки нет пропуска, «до» известно.
    assert current['revision'] == shipment['revision']
    assert changes(history[0])['reference'] == ([], ['Новый'])
    assert all(change.get('before') is not None for change in history[0]['changes'])
    assert history[1]['entity_id'] == item['id']
    assert changes(history[1]) == {'planned_quantity': (['5'], ['3'])}
    assert changes(history[2]) == {
        'container_type_code': (None, ['40HC']),
        'container_ownership': (None, ['COC']),
        'planned_quantity': (None, ['5']),
    }
    created = changes(history[3])
    assert created['customer_id'] == (None, [shipment['customer_id']])
    assert created['number'] == (None, [shipment['number']])

    older = await api.post('/api/v1/shipments/history', {
        'shipment_id': shipment['id'], 'before': history[1]['id'], 'limit': 1})
    assert [event['action'] for event in older['items']] == ['add_item']


async def test_history_shows_customer_booking_number(api):
    shipment = (await api.post('/api/v1/shipments/create', creation(), expected=201))['shipment']
    await api.post('/api/v1/shipments/update', {
        'shipment_id': shipment['id'], 'expected_revision': shipment['revision'],
        'customer_booking_number': 'BKG-9',
    })
    history = (await api.post('/api/v1/shipments/history', {'shipment_id': shipment['id']}))['items']
    assert changes(history[0]) == {'customer_booking_number': ([], ['BKG-9'])}


async def test_history_checks_access(api, shipments):
    shipment, _ = await setup_item(shipments)
    body = {'shipment_id': shipment['id']}
    await api.post('/api/v1/shipments/history', body, user='other', expected=404)
    await api.post('/api/v1/shipments/history', body, roles=[], expected=403)



async def test_transportation_creation_is_shown_on_item(api, shipments):
    shipment, item = await setup_item(shipments, 5)
    await shipments.create_transportations(item, 2)
    history = (await api.post('/api/v1/shipments/history', {'shipment_id': shipment['id']}))['items']
    latest = history[0]
    assert (latest['entity'], latest['action'], latest['entity_id']) == (
        'shipment_item', 'create_transportations', item['id'],
    )
    assert latest['revision'] == item['revision'] + 1


def route_changes(event):
    """Изменения участков: (id участка, поле) → (до, после)."""
    return {
        (change['subject']['id'], change['field']): (change.get('before'), change.get('after'))
        for change in event['changes']
        if change.get('subject', {}).get('entity') == 'route_segment'
    }


async def test_route_changes_are_shown_by_segment(api):
    sea = {'id': str(uuid4()), 'type': 'sea', 'sea': {'vessel': 'Альфа', 'voyage': '1'}}
    road = {'id': str(uuid4()), 'type': 'road'}
    extra = {'id': str(uuid4()), 'type': 'road'}
    shipment = (await api.post(
        '/api/v1/shipments/create', creation(route_segments=[sea, road]), expected=201,
    ))['shipment']
    changed = {**sea, 'sea': {'vessel': 'Бета', 'voyage': '1'}}
    await api.post('/api/v1/shipments/update', {
        'shipment_id': shipment['id'], 'expected_revision': 1,
        'route_segments': [road, changed, extra],
    })
    await api.post('/api/v1/shipments/update', {
        'shipment_id': shipment['id'], 'expected_revision': 2,
        'route_segments': [road, changed],
    })

    history = (await api.post('/api/v1/shipments/history', {'shipment_id': shipment['id']}))['items']
    removed, updated, created = history
    assert route_changes(created) == {
        (sea['id'], 'included'): (None, ['true']),
        (sea['id'], 'position'): (None, ['1']),
        (sea['id'], 'type'): (None, ['sea']),
        (sea['id'], 'sea.vessel'): (None, ['Альфа']),
        (sea['id'], 'sea.voyage'): (None, ['1']),
        (road['id'], 'included'): (None, ['true']),
        (road['id'], 'position'): (None, ['2']),
        (road['id'], 'type'): (None, ['road']),
    }
    # Перестановка меняет только номера участков, правка — только изменённое поле.
    assert route_changes(updated) == {
        (road['id'], 'position'): (['2'], ['1']),
        (sea['id'], 'position'): (['1'], ['2']),
        (sea['id'], 'sea.vessel'): (['Альфа'], ['Бета']),
        (extra['id'], 'included'): (['false'], ['true']),
        (extra['id'], 'position'): ([], ['3']),
        (extra['id'], 'type'): ([], ['road']),
    }
    assert route_changes(removed) == {
        (extra['id'], 'included'): (['true'], ['false']),
        (extra['id'], 'position'): (['3'], []),
        (extra['id'], 'type'): (['road'], []),
    }
