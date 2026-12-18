from datetime import datetime
import asyncio
import copy
from uuid import uuid4
import pytest
from test_sales import changes, inquiry, references, ORG, CUSTOMER, SHIPMENT

BASE = '/api/v1/sales/proposals/'
LABEL = '66666666-6666-4666-8666-666666666666'

@pytest.fixture(autouse=True)
def finance(mockserver):
    state = {'rate': 90000000, 'name': 'Фрахт'}
    @mockserver.json_handler('/api/v1/finance/settings/get')
    def settings(request):
        return {'reporting_currency':'RUB','revision':0,'outgoing_number_template':'X-{sequence}',
                'incoming_number_template':'Y-{sequence}','reset_numbers_yearly':False}
    @mockserver.json_handler('/api/v1/exchange-rates/get')
    def rate(request):
        return {'date':request.json['date'],'source':'cbr','rate_millionths':state['rate']}
    state.update(labels=[], suppliers=[], direction='both')

    def label_data(identifier):
        return {'id':identifier,'name':state['name'],'direction':state['direction'],'unit':'transportation',
               'currency':state.get('currency', 'USD'),'vat_mode':'exempt','vat_rate_basis_points':None,
               'note':None,'archived':False,'revision':1}

    @mockserver.json_handler('/api/v1/financial-labels/get')
    def label(request):
        return {'label': label_data(request.json['id'])}

    def ids(request, key):
        query, = request.json['filters']
        assert query['field'] == 'id'
        assert request.json['limit'] == len(set(query['values'])) == len(query['values'])
        state[key].append(set(query['values']))
        return reversed(query['values'])

    @mockserver.json_handler('/api/v1/financial-labels/list')
    def labels(request):
        return {'items': [label_data(identifier) for identifier in ids(request, 'labels')]}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def suppliers(request):
        return {'items': [{'id': identifier, 'name': 'Поставщик ' + identifier,
            'revision': 1, 'archived': False, 'roles': [], 'own_company': False,
            'contacts': [], 'legal_name': None, 'country_code': 'RU', 'tax_id': None,
            'registration_id': None, 'legal_address': None}
            for identifier in ids(request, 'suppliers')]}
    return state

async def draft(api, **fields):
    incoming = {**inquiry(), **fields}
    await api.post('/api/v1/sales/inquiries/save',incoming)
    price = {'price_minor':230000,'currency':'USD','price_mode':'gross','vat_mode':'rate','vat_rate_basis_points':2000}
    value={'id':str(uuid4()),'inquiry_id':incoming['id'],'expected_revision':0,'title':'Морем',
           'calculation_date':'2026-11-08','valid_until':'2026-11-30','lines':[{'id':str(uuid4()),'label_id':LABEL,
           'unit':'transportation','quantity_milli':1000,'sale':price,
           'purchase':{**price,'price_minor':200000},'supplier_id':CUSTOMER}]}
    return incoming,value

async def test_proposal_rounding_history_and_frozen_snapshot(api,finance):
    incoming,value=await draft(api)
    saved=(await api.post(BASE+'save',value))['item']
    assert saved['lines'][0]['sale']=={'net_minor':191667,'vat_minor':38333,'total_minor':230000}
    assert saved['reporting']['sale']['net_minor']==17250030
    assert saved['customer_name']=='Клиент'
    assert saved['lines'][0]['label_name']=='Фрахт'
    await api.post(BASE+'save',value,expected=409)
    value['expected_revision']=1
    value['title']='Вариант 2'
    saved=(await api.post(BASE+'save',value))['item']
    finance.update(rate=100000000,name='Новое имя')
    offered=(await api.post(BASE+'action',{'id':value['id'],'expected_revision':2,'action':'offer'}))['item']
    assert offered['rates']==saved['rates']
    assert offered['lines']==saved['lines']
    await api.post(BASE+'save',{**value,'expected_revision':3},expected=409)
    accepted=(await api.post(BASE+'action',{'id':value['id'],'expected_revision':3,'action':'accept'}))['item']
    assert accepted['status']=='accepted'
    current=(await api.post('/api/v1/sales/inquiries/get',{'id':incoming['id']}))['item']
    assert current['accepted_proposal_id']==value['id']
    assert current['accepted_proposal_revision']==4
    history=(await api.post(BASE+'history',{'id':value['id']}))['items']
    assert [(v['revision'],v['action']) for v in history]==[
        (4,'accept_proposal'),(3,'offer_proposal'),(2,'update_proposal'),(1,'create_proposal')]
    assert changes(history[1])=={'status':(['draft'],['offered'])}
    assert changes(history[2])=={'input.title':(['Морем'],['Вариант 2'])}
    created=history[3]['changes']
    assert {'field':'included','kind':'flag','after':['true'],
            'subject':{'entity':'proposal_line','id':value['lines'][0]['id']}} in created
    assert next(c for c in created if c['field']=='reporting.sale.net_minor')['after']==['17250030 RUB']
    assert (await api.post(BASE+'list',{'id':incoming['id']},user='other'))['items']==[]
    await api.post(BASE+'action',{'id':value['id'],'expected_revision':4,'action':'accept'},user='other',expected=404)
    await api.post(BASE+'save',value,roles=['sales.read', 'transport_locations.read'],expected=403)

async def test_cargo_required_before_calculating_proposal(api):
    incoming, value = await draft(api, cargo_description='')
    response = await api.post(BASE + 'save', value, expected=400)
    assert response['error'] == 'cargo_required'
    incoming.update(expected_revision=1, cargo_description='Оборудование')
    await api.post('/api/v1/sales/inquiries/save', incoming)
    await api.post(BASE + 'save', value)
    await api.post(BASE + 'action', {
        'id': value['id'], 'expected_revision': 1, 'action': 'offer',
    })
    accepted = (await api.post(BASE + 'action', {
        'id': value['id'], 'expected_revision': 2, 'action': 'accept',
    }))['item']
    assert accepted['status'] == 'accepted'
    assert accepted['inquiry_revision'] == 2


async def test_proposal_validation(api):
    incoming,value=await draft(api)
    bad=copy.deepcopy(value);bad['lines'][0]['sale']['vat_mode']='exempt'
    await api.post(BASE+'save',bad,expected=400)
    bad=copy.deepcopy(value);bad['lines'][0]['route_segment_id']=str(uuid4())
    await api.post(BASE+'save',bad,expected=400)
    await api.post(BASE+'save',{**value,'valid_until':'2026-10-01'},expected=400)
    bad=copy.deepcopy(value);bad['lines'].append(copy.deepcopy(bad['lines'][0]))
    await api.post(BASE+'save',bad,expected=400)
    value['lines'][0].pop('supplier_id')
    await api.post(BASE+'save',value)
    await api.post(BASE+'action',{'id':value['id'],'expected_revision':1,'action':'offer'})
    await api.post(BASE+'action',{'id':value['id'],'expected_revision':2,'action':'accept'},expected=400)


def forwarding_lines(segments):
    price = {'currency': 'RUB', 'price_mode': 'gross', 'vat_mode': 'exempt'}
    return [
        {
            'id': str(uuid4()), 'label_id': str(uuid4()), 'supplier_id': str(uuid4()),
            'route_segment_id': segment['id'], 'note': service,
            'unit': 'transportation', 'quantity_milli': 1000,
            'sale': {**price, 'price_minor': sale},
            'purchase': {**price, 'price_minor': purchase},
        }
        for segment, service, sale, purchase in [
            (segments[0], 'Автоперевозка', 800_000, 650_000),
            (segments[1], 'Морской фрахт', 1_800_000, 1_500_000),
            (segments[1], 'Терминальная обработка', 360_000, 310_000),
            (segments[2], 'Вывоз', 700_000, 600_000),
        ]
    ]


def assert_forwarding_import(batch, proposal, revision):
    assert batch['id']
    assert batch['source'] == {
        'type': 'sales.proposal', 'id': proposal['id'], 'revision': revision,
    }
    items = batch['items']
    assert len(items) == len({item['id'] for item in items}) == 8
    for item in items:
        shipment_id = item.get('shipment_id')
        assert shipment_id == SHIPMENT, (
            f"Начисление {item['id']}: получен shipment_id={shipment_id}, ожидался {SHIPMENT}"
        )
        assert item['currency'] == item['invoice_currency'] == 'RUB'
        assert item['quantity_milli'] == 1000
        assert item['vat_mode'] == 'exempt'

    for line in proposal['lines']:
        pair = {
            (item['direction'], item['counterparty_id'], item['price_minor'])
            for item in items if item['label_id'] == line['label_id']
        }
        assert pair == {
            ('income', CUSTOMER, line['sale']['price_minor']),
            ('expense', line['supplier_id'], line['purchase']['price_minor']),
        }
    for direction, total in [('income', 3_660_000), ('expense', 3_060_000)]:
        prices = [item['price_minor'] for item in items if item['direction'] == direction]
        assert len(prices) == 4
        assert sum(prices) == total


@pytest.mark.uservice_oneshot(config_hooks=['configure_dispatcher'])
@pytest.mark.parametrize('final_status', [200, 400, 404, 409])
async def test_accepted_proposal_transfer_retries_without_changing_import(
    api, mockserver, mocked_time, finance, final_status,
):
    finance.update(currency='RUB')
    commands = []
    deliveries = []

    @mockserver.json_handler('/service-token')
    def token(request):
        return {'access_token': 'sales-delivery-token'}

    @mockserver.json_handler('/api/internal/v1/shipments/ensure-created')
    def shipment(request):
        commands.append(copy.deepcopy(request.json))
        return {'shipment': {
            'id': SHIPMENT, 'revision': 1, 'number': 'S-1', 'customer_id': CUSTOMER,
            'shipment_date': '2026-11-08', 'status': 'Новая', 'route_segments': [],
        }}

    @mockserver.handler('/api/internal/v1/service-charges/apply-import')
    def transfer(request):
        deliveries.append(copy.deepcopy(request.json))
        if len(deliveries) == 1:
            return mockserver.make_response(
                status=503, json={'error': 'unavailable', 'message': 'Retry'},
            )
        if final_status != 200:
            return mockserver.make_response(
                status=final_status, json={'error': 'import_conflict', 'message': 'Conflict'},
            )
        return mockserver.make_response(status=200, json={'imported': True})

    segments = [
        {'id': str(uuid4()), 'type': 'international_road', 'plan': {
            'origin_name': 'Милан', 'destination_name': 'Генуя',
            'departure_date': '2030-01-10', 'arrival_date': '2030-01-11',
        }},
        {'id': str(uuid4()), 'type': 'sea', 'sea': {
            'voyage': 'Генуя — Новороссийск', 'eta': '2030-01-19',
        }},
        {'id': str(uuid4()), 'type': 'pickup', 'plan': {
            'origin_name': 'Новороссийск', 'destination_name': 'Краснодар',
            'departure_date': '2030-01-20', 'arrival_date': '2030-01-21',
        }},
    ]
    plan = [{'container_type_code': '40HC', 'container_ownership': 'COC', 'planned_quantity': 5}]
    incoming, value = await draft(api, route_segments=segments, planned_containers=plan)
    value['lines'] = forwarding_lines(segments)
    await api.post(BASE + 'save', value)
    await api.post(BASE + 'action', {'id': value['id'], 'expected_revision': 1, 'action': 'offer'})
    accepted = (await api.post(BASE + 'action', {
        'id': value['id'], 'expected_revision': 2, 'action': 'accept',
    }))['item']
    mocked_time.set(datetime.fromisoformat('2026-12-01T12:00:00Z'))
    create = '/api/v1/sales/inquiries/create-shipment'
    command = {'id': incoming['id'], 'expected_revision': 2}
    assert (await api.post(create, command))['item']['converting']
    pending = (await api.post(create, command))['item']
    assert pending['converting'] or pending.get('shipment_id') == SHIPMENT
    for _ in range(200):
        item = (await api.post('/api/v1/sales/inquiries/get', {'id': incoming['id']}))['item']
        if item.get('shipment_id'):
            break
        await asyncio.sleep(0.05)
    assert item.get('shipment_id') == SHIPMENT, (len(commands), len(deliveries))
    assert not item['converting']
    assert item.get('conversion_error') == (
        None if final_status == 200 else f'Finance HTTP {final_status}'
    )
    assert item['accepted_proposal_id'] == value['id']
    assert item['accepted_proposal_revision'] == accepted['revision'] == 3
    assert (await api.post(create, command))['item'] == item
    assert len(commands) == 2
    assert commands[0] == commands[1]
    assert commands[0]['source'] == {'type': 'sales.inquiry', 'id': incoming['id']}
    payload = commands[0]['shipment']
    assert payload['idempotency_key'] == f"sales.inquiry:{incoming['id']}:2"
    assert payload['customer_id'] == CUSTOMER
    assert payload['route_segments'] == segments
    assert payload['planned_containers'] == plan
    assert len(deliveries) == 2
    assert deliveries[0] == deliveries[1]
    assert_forwarding_import(deliveries[0], value, accepted['revision'])


@pytest.mark.parametrize('rate,price,expected', [(500000, 1, 1), (1499999, 1, 1), (1500000, 1, 2), (90000000, 100000000, 9000000000)])
async def test_reporting_conversion_rounds_half_up(api, finance, rate, price, expected):
    _, value = await draft(api)
    finance['rate'] = rate
    line = value['lines'][0]
    line.pop('purchase')
    line['sale'].update(price_minor=price, price_mode='net', vat_mode='exempt')
    line['sale'].pop('vat_rate_basis_points')
    saved = (await api.post(BASE + 'save', value))['item']
    assert saved['reporting']['sale']['total_minor'] == expected


async def test_inquiry_changed_during_calculation_does_not_save_proposal(api, mockserver, pgsql):
    incoming, value = await draft(api)

    @mockserver.json_handler('/api/v1/exchange-rates/get')
    def rate(request):
        cursor = pgsql['sales'].cursor()
        cursor.execute(
            'UPDATE sales_inquiries SET revision = revision + 1 WHERE id = %s',
            (incoming['id'],),
        )
        return {'date': request.json['date'], 'source': 'cbr', 'rate_millionths': 90000000}

    result = await api.post(BASE + 'save', value, expected=409)
    assert result['error'] == 'inquiry_changed'
    assert (await api.post(BASE + 'list', {'id': incoming['id']}))['items'] == []


@pytest.mark.parametrize('status', [403, 404, 503, 200])
async def test_calculation_dependency_failure_does_not_save_proposal(api, mockserver, status):
    incoming, value = await draft(api)

    @mockserver.handler('/api/v1/financial-labels/list')
    def unavailable(request):
        if status == 200:
            return mockserver.make_response('invalid-response', status=status)
        return mockserver.make_response(status=status, json={'error': 'unavailable', 'message': 'Ошибка справочника'})

    expected = status if status in (403, 404) else 503
    result = await api.post(BASE + 'save', value, expected=expected)
    assert result['error'] in ('reference_forbidden', 'reference_not_found', 'dependency_unavailable')
    assert (await api.post(BASE + 'list', {'id': incoming['id']}))['items'] == []

async def test_proposal_batches_distinct_references_once_per_save(api, finance):
    _, value = await draft(api)
    supplier, label = str(uuid4()), str(uuid4())
    first = value['lines'][0]
    value['lines'].extend([
        {**first, 'id': str(uuid4())},
        {**first, 'id': str(uuid4()), 'supplier_id': supplier, 'label_id': label},
    ])
    for revision in range(2):
        value['expected_revision'] = revision
        saved = (await api.post(BASE + 'save', value))['item']
        assert [line['supplier_name'] for line in saved['lines']] == [
            'Поставщик ' + identifier for identifier in (CUSTOMER, CUSTOMER, supplier)]
        assert finance['labels'] == [{LABEL, label}] * (revision + 1)
        assert finance['suppliers'] == [{CUSTOMER, supplier}] * (revision + 1)


@pytest.mark.parametrize('resource', ['financial-labels', 'counterparties'])
async def test_missing_batch_reference_does_not_save_proposal(api, mockserver, resource):
    incoming, value = await draft(api)

    @mockserver.json_handler(f'/api/v1/{resource}/list')
    def missing(request):
        return {'items': []}

    result = await api.post(BASE + 'save', value, expected=404)
    assert result['error'] == 'reference_not_found'
    assert (await api.post(BASE + 'list', {'id': incoming['id']}))['items'] == []


async def test_cached_label_is_validated_for_each_line(api, finance):
    _, value = await draft(api)
    finance['direction'] = 'income'
    purchase_line = copy.deepcopy(value['lines'][0])
    purchase_line['id'] = str(uuid4())
    value['lines'][0].pop('purchase')
    value['lines'][0].pop('supplier_id')
    value['lines'].append(purchase_line)
    response = await api.post(BASE + 'save', value, expected=400)
    assert response['error'] == 'invalid_label'
    assert finance['labels'] == [{LABEL}]


@pytest.mark.parametrize('action', ['offer', 'accept'])
async def test_expired_proposal_cannot_be_fixed_or_accepted(api, mocked_time, action):
    incoming, value = await draft(api)
    saved = (await api.post(BASE + 'save', value))['item']
    if action == 'accept':
        saved = (await api.post(BASE + 'action', {
            'id': value['id'], 'expected_revision': saved['revision'], 'action': 'offer',
        }))['item']
    mocked_time.set(datetime.fromisoformat('2026-12-01T00:00:00Z'))
    error = await api.post(BASE + 'action', {
        'id': value['id'], 'expected_revision': saved['revision'], 'action': action,
    }, expected=400)
    assert error['error'] == 'proposal_expired'
    current = (await api.post(BASE + 'list', {'id': incoming['id']}))['items'][0]
    assert current['revision'] == saved['revision']
    assert current['status'] == saved['status']


async def test_proposal_valid_until_is_inclusive(api, mocked_time):
    _, value = await draft(api)
    await api.post(BASE + 'save', value)
    mocked_time.set(datetime.fromisoformat('2026-11-30T23:59:59Z'))
    await api.post(BASE + 'action', {'id': value['id'], 'expected_revision': 1, 'action': 'offer'})
    accepted = (await api.post(BASE + 'action', {
        'id': value['id'], 'expected_revision': 2, 'action': 'accept',
    }))['item']
    assert accepted['status'] == 'accepted'
