"""Поставки, позиции плана и создание перевозок по позиции через HTTP и настоящую БД."""

import asyncio
from uuid import uuid4
import pytest

CREATE_TRANSPORTATIONS = '/api/v1/shipment-items/create-transportations'


async def setup_item(shipments, quantity=5):
    shipment = await shipments.create()
    return shipment, await shipments.add_item(shipment, quantity)


def creation(item, quantity=3):
    return {
        'item_id': item['id'],
        'expected_revision': item['revision'],
        'quantity': quantity,
        'idempotency_key': str(uuid4()),
    }


async def test_create_transportations_replay_and_revision(api, shipments, pgsql):
    _, item = await setup_item(shipments)
    body = creation(item)
    first = await api.post(CREATE_TRANSPORTATIONS, body, expected=201)
    assert len(set(first['transportation_ids'])) == 3
    assert first['item']['revision'] == item['revision'] + 1
    plan = await api.post('/api/v1/shipment-items/list', {'shipment_id': item['shipment_id']})
    assert plan['items'][0]['created_quantity'] == 3
    with pgsql['logistics'].cursor() as cursor:
        cursor.execute(
            "UPDATE idempotent_results SET request = jsonb_set("
            "request, '{item_id}', to_jsonb(%s::text)) WHERE key = %s",
            (item['id'].upper(), body['idempotency_key']),
        )
    assert await api.post(CREATE_TRANSPORTATIONS, body, expected=201) == first
    await api.post(CREATE_TRANSPORTATIONS, {**body, 'quantity': 2}, expected=409)
    # Новый ключ со старой редакцией позиции: пользователь не видел созданных перевозок.
    stale = await api.post(
        CREATE_TRANSPORTATIONS, {**body, 'idempotency_key': str(uuid4())}, expected=409
    )
    assert stale['error'] == 'revision_conflict'
    await api.post(CREATE_TRANSPORTATIONS, creation(first['item'], 2), expected=201)
    await api.post(
        '/api/v1/shipment-items/update',
        {'item_id': item['id'], 'expected_revision': 3, 'planned_quantity': 2},
    )


async def test_transportations_belong_to_item_and_inherit_route(api, shipments):
    stage = {'id': str(uuid4()), 'mode': 'sea'}
    shipment = await shipments.create([stage])
    item = await shipments.add_item(shipment, 2, container='20DC', ownership='SOC')
    result = await shipments.create_transportations(item, 2)
    listed = await api.post(
        '/api/v1/transportations/list',
        {'filters': [{'field': 'item_id', 'values': [item['id']]}]},
    )
    assert {value['id'] for value in listed['items']} == set(result['transportation_ids'])
    for value in listed['items']:
        assert value['shipment_id'] == shipment['id']
        assert value['container_type_code'] == '20DC'
        assert value['container_ownership'] == 'SOC'
        assert value['revision'] == 1
        assert [segment['id'] for segment in value['route_segments']] == [stage['id']]
        assert 'number' not in value and 'container_number' not in value


@pytest.mark.parametrize(
    'user,roles,status',
    [('other', None, 404), ('author', ['shipments.read', 'transportations.write'], 403)],
)
async def test_create_transportations_access(api, shipments, user, roles, status):
    _, item = await setup_item(shipments)
    await api.post(
        CREATE_TRANSPORTATIONS, creation(item), user=user, roles=roles, expected=status
    )


async def test_concurrent_creations_need_fresh_revision(api, shipments):
    shipment, item = await setup_item(shipments)

    async def create():
        return await api.post(CREATE_TRANSPORTATIONS, creation(item), expected=(201, 409))

    results = await asyncio.gather(create(), create())
    assert sorted('item' in value for value in results) == [False, True]
    plan = await api.post('/api/v1/shipment-items/list', {'shipment_id': shipment['id']})
    assert plan['items'][0]['created_quantity'] == 3
    assert plan['items'][0]['available_quantity'] == 2


async def test_creation_over_plan_is_counted_as_excess(api, shipments):
    shipment, item = await setup_item(shipments, quantity=2)
    await shipments.create_transportations(item, 3)
    plan = await api.post('/api/v1/shipment-items/list', {'shipment_id': shipment['id']})
    assert plan['items'][0]['available_quantity'] == 0
    assert plan['items'][0]['excess_quantity'] == 1


@pytest.mark.parametrize(
    'user,roles,status', [('other', None, 404), ('unknown', None, 403), ('author', [], 403)]
)
async def test_access(api, shipments, user, roles, status):
    shipment, _ = await setup_item(shipments)
    await api.post(
        '/api/v1/shipments/get',
        {'shipment_id': shipment['id']},
        user=user,
        roles=roles,
        expected=status,
    )


async def test_revision_and_idempotent_create(api):
    body = {'customer_id': str(uuid4()), 'reference': 'Первый', 'idempotency_key': str(uuid4())}
    first = await api.post('/api/v1/shipments/create', body, expected=201)
    assert await api.post('/api/v1/shipments/create', body, expected=201) == first
    shipment = first['shipment']
    update = {'shipment_id': shipment['id'], 'expected_revision': 1, 'reference': 'Новый'}
    changed = await api.post('/api/v1/shipments/update', update)
    assert changed['shipment']['revision'] == 2
    await api.post('/api/v1/shipments/update', update, expected=409)


@pytest.mark.parametrize('quantity', [0, -1, 101, '5', None])
async def test_invalid_quantity(api, shipments, quantity):
    _, item = await setup_item(shipments)
    await api.post(CREATE_TRANSPORTATIONS, {**creation(item), 'quantity': quantity}, expected=400)


async def test_list_pagination_and_counters(api, shipments):
    shipment, item = await setup_item(shipments)
    await shipments.create_transportations(item, 2)
    items = await api.post(
        '/api/v1/shipment-items/list', {'shipment_id': shipment['id'], 'limit': 1}
    )
    assert items['items'][0]['created_quantity'] == 2
    assert items['items'][0]['available_quantity'] == 3
    empty = await api.post(
        '/api/v1/shipment-items/list',
        {
            'shipment_id': shipment['id'],
            'after': items['items'][0]['id'],
            'limit': 1,
        },
    )
    assert empty['items'] == []
    await setup_item(shipments)
    first = await api.post('/api/v1/shipments/list', {'limit': 1})
    second = await api.post(
        '/api/v1/shipments/list', {'limit': 1, 'after': first['items'][0]['id']}
    )
    assert len(second['items']) == 1
    assert second['items'][0]['id'] != first['items'][0]['id']


async def test_idempotent_replay_has_one_audit_entry(api, pgsql):
    body = {'customer_id': str(uuid4()), 'idempotency_key': 'manual:' + str(uuid4())}
    first = await api.post('/api/v1/shipments/create', body, expected=201)
    with pgsql['logistics'].cursor() as cursor:
        cursor.execute(
            "UPDATE shipment_sources SET payload = jsonb_set(payload, '{customer_id}', to_jsonb(%s::text)) WHERE shipment_id = %s",
            (body['customer_id'].upper(), first['shipment']['id']),
        )
    assert await api.post('/api/v1/shipments/create', body, expected=201) == first
    with pgsql['logistics'].cursor() as cursor:
        cursor.execute(
            'SELECT count(*) FROM change_log WHERE entity_id = %s', (first['shipment']['id'],)
        )
        assert cursor.fetchone()[0] == 1


async def test_audit_failure_rolls_back_creation(api, shipments, pgsql):
    _, item = await setup_item(shipments)
    body = creation(item)
    database = pgsql['logistics']
    # Ошибка последнего INSERT откатывает перевозки, редакцию позиции и ключ повтора.
    with database.cursor() as cursor:
        cursor.execute("""
            ALTER TABLE change_log ADD CONSTRAINT test_reject_creation_audit
            CHECK (action <> 'create_transportations') NOT VALID
        """)
    try:
        await asyncio.wait_for(api.post(CREATE_TRANSPORTATIONS, body, expected=500), timeout=5)
        with database.cursor() as cursor:
            cursor.execute(
                'SELECT count(*) FROM transportations WHERE item_id = %s::UUID', (item['id'],)
            )
            assert cursor.fetchone()[0] == 0
            cursor.execute(
                'SELECT count(*) FROM idempotent_results WHERE key = %s', (body['idempotency_key'],)
            )
            assert cursor.fetchone()[0] == 0
    finally:
        with database.cursor() as cursor:
            cursor.execute('ALTER TABLE change_log DROP CONSTRAINT test_reject_creation_audit')
    # Тот же ключ и та же редакция позиции доступны сразу после неудачной транзакции.
    result = await asyncio.wait_for(
        api.post(CREATE_TRANSPORTATIONS, body, expected=201), timeout=5
    )
    assert len(result['transportation_ids']) == 3
