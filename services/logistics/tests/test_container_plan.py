"""План сопоставляется с актуальным фактом перевозок, а не с историей их создания."""
import asyncio
from uuid import uuid4
from test_shipments import setup_item


async def plan(api, shipment):
    return await api.post('/api/v1/shipment-items/list', {'shipment_id': shipment['id']})


async def create_manual(api, shipment, container, ownership=None):
    body = {
        'id': str(uuid4()), 'shipment_id': shipment['id'], 'type': 'container',
        'hazardous': False, 'container_type_code': container,
    }
    if ownership is not None:
        body['container_ownership'] = ownership
    return (await api.post('/api/v1/transportations/create', body))['transportation']


async def test_manual_fact_and_container_changes_are_counted(api, shipments):
    shipment, _ = await setup_item(shipments, 2)
    planned = [await create_manual(api, shipment, '40HC', 'COC') for _ in range(3)]
    await create_manual(api, shipment, '20DC', 'SOC')
    for _ in range(2):
        await create_manual(api, shipment, '40HC')
    result = await plan(api, shipment)
    position = result['items'][0]
    assert (
        position['created_quantity'], position['available_quantity'], position['excess_quantity']
    ) == (3, 0, 1)
    assert result['unplanned_items'] == [
        {'container_type_code': '20DC', 'container_ownership': 'SOC', 'quantity': 1},
        {'container_type_code': '40HC', 'quantity': 2},
    ]
    # Изменение SOC/COC у фактической перевозки сразу меняет сопоставление.
    for transportation in planned:
        await api.post('/api/v1/transportations/update', {
            'transportation_id': transportation['id'], 'expected_revision': 1,
            'type': 'container', 'hazardous': False,
            'container_type_code': '40HC', 'container_ownership': 'SOC',
        })
    result = await plan(api, shipment)
    assert result['items'][0]['created_quantity'] == 0
    assert result['items'][0]['available_quantity'] == 2
    assert len(result['unplanned_items']) == 3


async def test_plan_can_be_reduced_below_fact_and_to_zero(api, shipments):
    shipment, item = await setup_item(shipments, 5)
    item = (await shipments.create_transportations(item, 4))['item']
    for quantity in [2, 0]:
        item = (await api.post('/api/v1/shipment-items/update', {
            'item_id': item['id'], 'expected_revision': item['revision'],
            'planned_quantity': quantity,
        }))['item']
        row = (await plan(api, shipment))['items'][0]
        assert row['excess_quantity'] == 4 - quantity
        assert row['available_quantity'] == 0


async def test_identical_plan_rows_merge_with_idempotency(api, shipments):
    shipment, item = await setup_item(shipments, 5)
    revision = (await plan(api, shipment))['plan_revision']
    body = {'shipment_id': shipment['id'], 'expected_plan_revision': revision,
        'container_type_code': '40HC', 'container_ownership': 'COC', 'planned_quantity': 2,
        'idempotency_key': str(uuid4())}
    first = await api.post('/api/v1/shipment-items/add', body, expected=201)
    assert await api.post('/api/v1/shipment-items/add', body, expected=201) == first
    rows = (await plan(api, shipment))['items']
    assert len(rows) == 1
    assert rows[0]['id'] == item['id']
    assert rows[0]['planned_quantity'] == 7
    assert rows[0]['revision'] == 2


async def test_failed_add_releases_idempotency_key_and_replay_waits(api, shipments):
    shipment, _ = await setup_item(shipments, 5)
    revision = (await plan(api, shipment))['plan_revision']
    body = {'shipment_id': shipment['id'], 'expected_plan_revision': revision + 1,
        'container_type_code': '40HC', 'container_ownership': 'COC', 'planned_quantity': 2,
        'idempotency_key': str(uuid4())}
    # Отклонённый запрос откатывает занятый ключ: тот же ключ можно отправить снова.
    await api.post('/api/v1/shipment-items/add', body, expected=409)
    body['expected_plan_revision'] = revision
    first, second = await asyncio.gather(
        api.post('/api/v1/shipment-items/add', body, expected=201),
        api.post('/api/v1/shipment-items/add', body, expected=201),
    )
    assert first == second
    assert (await plan(api, shipment))['items'][0]['planned_quantity'] == 7


async def test_plan_revision_is_separate_from_shipment_revision(api, shipments):
    shipment, item = await setup_item(shipments, 5)
    # Создание и первая позиция: план в редакции 2, поставка не изменилась.
    assert (await plan(api, shipment))['plan_revision'] == 2
    selected = (await api.post('/api/v1/shipments/get', {'shipment_id': shipment['id']}))['shipment']
    assert selected['revision'] == shipment['revision']

    # Правка полей поставки не мешает добавлению позиции по прочитанной редакции плана.
    await api.post('/api/v1/shipments/update', {
        'shipment_id': shipment['id'], 'expected_revision': selected['revision'], 'reference': 'Новый',
    })
    body = {'shipment_id': shipment['id'], 'expected_plan_revision': 2,
        'container_type_code': '20DC', 'container_ownership': 'SOC', 'planned_quantity': 1,
        'idempotency_key': str(uuid4())}
    await api.post('/api/v1/shipment-items/add', body, expected=201)
    # И наоборот: после добавления поставку можно править по прежней редакции.
    await api.post('/api/v1/shipments/update', {
        'shipment_id': shipment['id'], 'expected_revision': selected['revision'] + 1,
        'reference': 'Ещё новее',
    })

    # Правка количества тоже меняет план: добавление по старой редакции отклоняется.
    await api.post('/api/v1/shipment-items/update', {
        'item_id': item['id'], 'expected_revision': item['revision'], 'planned_quantity': 4,
    })
    assert (await plan(api, shipment))['plan_revision'] == 4
    stale = {**body, 'expected_plan_revision': 3, 'idempotency_key': str(uuid4())}
    result = await api.post('/api/v1/shipment-items/add', stale, expected=409)
    assert result['error'] == 'revision_conflict'
