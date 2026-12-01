"""История поставки: изменения её полей и плановых позиций в общем формате."""
from test_shipments import setup_item


def changes(event):
    """Изменения события: поле → (до, после); «до» None — состояние до не известно."""
    return {
        change['field']: (change.get('before'), change.get('after'))
        for change in event['changes']
    }


async def test_history_includes_items_with_shipment_changes(api):
    shipment, item = await setup_item(api, 5)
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


async def test_history_checks_access(api):
    shipment, _ = await setup_item(api)
    body = {'shipment_id': shipment['id']}
    await api.post('/api/v1/shipments/history', body, user='other', expected=404)
    await api.post('/api/v1/shipments/history', body, roles=[], expected=403)
