from datetime import datetime
import copy
from uuid import uuid4
import pytest
from test_sales import changes, inquiry, references
from test_proposals import LABEL, CUSTOMER, finance

BASE = '/api/v1/sales/rfqs/'

async def setup_rfq(api):
    incoming = inquiry()
    segment = {'id': str(uuid4()), 'type': 'sea'}
    incoming['route_segments'] = [segment]
    await api.post('/api/v1/sales/inquiries/save', incoming)
    value = {'id': str(uuid4()), 'inquiry_id': incoming['id'],
             'route_segment_id': segment['id'], 'title': 'Морской фрахт',
             'responsible_subject': 'author', 'status': 'in_progress',
             'quotes': [], 'expected_revision': 0}
    return incoming, value


def quote(price=10000):
    return {'id': str(uuid4()), 'title': 'Прямая линия', 'supplier_id': CUSTOMER,
            'valid_until': '2026-12-31', 'delivery_days': 30,
            'lines': [{'id': str(uuid4()), 'label_id': LABEL, 'unit': 'transportation',
                       'quantity_milli': 1000, 'price': {'price_minor': price, 'currency': 'USD',
                       'price_mode': 'net', 'vat_mode': 'exempt'}}]}


@pytest.mark.parametrize('count', [0, 3, 100])
async def test_rfq_batches_suppliers(api, mockserver, finance, count):
    _, value = await setup_rfq(api)
    gets = []

    @mockserver.json_handler('/api/v1/counterparties/get')
    def customer(request):
        gets.append(request.json['id'])
        return {'counterparty': {'id': CUSTOMER, 'name': 'Клиент', 'revision': 1,
                'archived': False, 'roles': [], 'own_company': False, 'contacts': [],
                'legal_name': None, 'country_code': 'RU', 'tax_id': None,
                'registration_id': None, 'legal_address': None}}

    ids = sorted(str(uuid4()) for _ in range(count))
    sequence = ids.copy()
    if count == 3:
        sequence.insert(2, ids[0])
    value['quotes'] = [{**quote(), 'supplier_id': identifier} for identifier in sequence]
    saved = (await api.post(BASE + 'save', value))['item']
    assert gets == [CUSTOMER]
    assert finance['suppliers'] == ([set(ids)] if ids else [])
    assert [q['supplier_name'] for q in saved['input']['quotes']] == [
        'Поставщик ' + identifier for identifier in sequence]


@pytest.mark.parametrize('status, code', [
    (400, 'archived_supplier'), (403, 'reference_forbidden'), (404, 'reference_not_found'),
])
async def test_rfq_supplier_errors(api, mockserver, status, code):
    _, value = await setup_rfq(api)
    supplier = str(uuid4())
    value['quotes'] = [quote(), {**quote(), 'supplier_id': supplier}]

    @mockserver.handler('/api/v1/counterparties/list')
    def suppliers(request):
        assert request.json['filters'][0]['values'] == [supplier]
        if status == 403:
            return mockserver.make_response(
                status=403, json={'error': 'forbidden', 'message': 'Нет доступа'})
        archived = {'id': supplier, 'name': 'Архив', 'revision': 1, 'archived': True,
                    'roles': [], 'own_company': False, 'contacts': [], 'legal_name': None,
                    'country_code': 'RU', 'tax_id': None, 'registration_id': None,
                    'legal_address': None}
        return mockserver.make_response(status=200, json={'items': [archived] if status == 400 else []})

    error = await api.post(BASE + 'save', value, expected=status)
    assert error['error'] == code
    await api.post(BASE + 'get', {'id': value['id']}, expected=404)


async def test_rfq_permissions_isolation_revision_and_history(api):
    incoming, value = await setup_rfq(api)
    saved = (await api.post(BASE+'save', value))['item']
    assert saved['revision'] == 1
    assert saved['route_segment']['id'] == value['route_segment_id']
    await api.post(BASE+'save', value, expected=409)
    await api.post(BASE+'get', {'id':value['id']}, user='other', expected=404)
    assert (await api.post(BASE+'list', {'id':incoming['id']}, user='other'))['items'] == []
    await api.post(BASE+'save', value, roles=['sales.read', 'transport_locations.read'], expected=403)
    value.update(expected_revision=1, quotes=[quote(), quote(11000)], status='ready')
    saved = (await api.post(BASE+'save', value))['item']
    assert len(saved['input']['quotes']) == 2
    assert saved['input']['quotes'][0]['supplier_name'] == 'Клиент'
    assert saved['input']['quotes'][0]['lines'][0]['label_name'] == 'Фрахт'
    history = (await api.post(BASE+'history', {'id':value['id']}))['items']
    assert [(v['revision'], v['action']) for v in history] == [(2, 'update_rfq'), (1, 'create_rfq')]
    update = history[0]['changes']
    assert changes(history[0])['input.status'] == (['in_progress'], ['ready'])
    assert sorted(c['subject']['id'] for c in update if c['field'] == 'included') == sorted(
        q['id'] for q in value['quotes'])
    assert {'field': 'supplier_name', 'kind': 'text', 'before': [], 'after': ['Клиент'],
            'subject': {'entity': 'rfq_quote', 'id': value['quotes'][0]['id']}} in update
    bad = {**value, 'inquiry_id':str(uuid4()), 'expected_revision':2}
    await api.post(BASE+'save', bad, expected=404)


async def test_rfq_requires_current_segment_and_nonempty_ready_quotes(api):
    _, value = await setup_rfq(api)
    await api.post(BASE+'save', {**value,'route_segment_id':str(uuid4())}, expected=400)
    await api.post(BASE+'save', {**value,'status':'ready'}, expected=400)
    q = quote()
    await api.post(BASE+'save', {**value,'quotes':[q, q]}, expected=400)
    bad = copy.deepcopy(q)
    bad['lines'].append(copy.deepcopy(bad['lines'][0]))
    await api.post(BASE+'save', {**value,'quotes':[bad]}, expected=400)


async def test_proposal_uses_quote_snapshot_and_rejects_wrong_inquiry(api):
    incoming, value = await setup_rfq(api)
    value.update(quotes=[quote()], status='ready')
    await api.post(BASE+'save', value)
    q = value['quotes'][0]
    source = {'rfq_id':value['id'],'revision':1,'quote_id':q['id'],'line_id':q['lines'][0]['id']}
    line = {'id':str(uuid4()),'label_id':LABEL,'unit':'transportation','quantity_milli':1000,
            'sale':{**q['lines'][0]['price'],'price_minor':20000},'quote_source':source}
    proposal = {'id':str(uuid4()),'inquiry_id':incoming['id'],'expected_revision':0,
                'title':'Море','calculation_date':'2026-11-08','lines':[line]}
    saved = (await api.post('/api/v1/sales/proposals/save', proposal))['item']
    assert saved['input']['lines'][0]['purchase']['price_minor'] == 10000
    assert saved['input']['lines'][0]['supplier_id'] == CUSTOMER
    assert saved['input']['lines'][0]['route_segment_id'] == value['route_segment_id']
    assert saved['input']['lines'][0]['quote_source']['valid_until'] == q['valid_until']
    value.update(expected_revision=1)
    value['quotes'][0]['lines'][0]['price']['price_minor'] = 15000
    await api.post(BASE+'save', value)
    proposal['expected_revision'] = 1
    # Котировка берётся только из текущей редакции RFQ: ссылка на старую — конфликт.
    error = await api.post('/api/v1/sales/proposals/save', proposal, expected=409)
    assert error['error'] == 'rfq_changed'
    source['revision'] = 2
    saved = (await api.post('/api/v1/sales/proposals/save', proposal))['item']
    assert saved['input']['lines'][0]['purchase']['price_minor'] == 15000
    other = inquiry()
    await api.post('/api/v1/sales/inquiries/save', other)
    await api.post('/api/v1/sales/proposals/save', {**proposal,'inquiry_id':other['id']}, expected=400)
    proposal['calculation_date'] = '2027-01-01'
    await api.post('/api/v1/sales/proposals/save', proposal, expected=400)


@pytest.mark.uservice_oneshot(config_hooks=['configure_dispatcher'])
async def test_rfq_assignment_ready_notifications_retry_and_no_edit_spam(api, mockserver):
    import asyncio
    @mockserver.json_handler('/service-token')
    def token(request): return {'access_token':'sales-delivery-token'}
    calls=[]
    @mockserver.handler('/api/internal/v1/events/publish')
    def notify(request):
        calls.append(copy.deepcopy(request.json))
        return mockserver.make_response(status=503 if len(calls)==1 else 200,
            json={'error':'unavailable','message':'Retry'} if len(calls)==1 else {'accepted':True})
    _,value=await setup_rfq(api)
    await api.post(BASE+'save',value)
    for _ in range(200):
        if len(calls)>=2:break
        await asyncio.sleep(.05)
    assert len(calls)==2 and calls[0]==calls[1]
    assert calls[1]['type']=='sales.rfq.assigned'
    value.update(expected_revision=1,status='ready',quotes=[quote()])
    await api.post(BASE+'save',value)
    for _ in range(200):
        if len(calls)>=3:break
        await asyncio.sleep(.05)
    assert calls[2]['type']=='sales.rfq.ready'
    value.update(expected_revision=2,note='Уточнение')
    await api.post(BASE+'save',value)
    await asyncio.sleep(.2)
    assert len(calls)==3


async def test_combine_suppliers_for_different_legs_and_reject_changed_route(api):
    incoming, first = await setup_rfq(api)
    second_leg = {'id':str(uuid4()),'type':'air'}
    incoming.update(expected_revision=1,route_segments=[*incoming['route_segments'],second_leg])
    await api.post('/api/v1/sales/inquiries/save',incoming)
    second = {**first,'id':str(uuid4()),'route_segment_id':second_leg['id']}
    for rfq,supplier in [(first,CUSTOMER),(second,str(uuid4()))]:
        rfq.update(status='ready',quotes=[{**quote(),'supplier_id':supplier}])
        await api.post(BASE+'save',rfq)
    lines=[]
    for rfq in [first,second]:
        q=rfq['quotes'][0]
        lines.append({'id':str(uuid4()),'label_id':LABEL,'unit':'transportation','quantity_milli':1000,
                      'sale':q['lines'][0]['price'],'quote_source':{'rfq_id':rfq['id'],'revision':1,
                      'quote_id':q['id'],'line_id':q['lines'][0]['id']}})
    body={'id':str(uuid4()),'inquiry_id':incoming['id'],'expected_revision':0,
          'title':'Комбинированный маршрут','calculation_date':'2026-11-08','lines':lines}
    saved=(await api.post('/api/v1/sales/proposals/save',body))['item']
    result=saved['input']['lines']
    assert {v['route_segment_id'] for v in result}=={first['route_segment_id'],second_leg['id']}
    assert len({v['supplier_id'] for v in result})==2
    incoming.update(expected_revision=2)
    incoming['route_segments'][0]['type']='rail'
    await api.post('/api/v1/sales/inquiries/save',incoming)
    await api.post('/api/v1/sales/proposals/save',{**body,'expected_revision':1},expected=400)


@pytest.mark.parametrize('status, expected_status, code', [
    (403, 403, 'reference_forbidden'),
    (404, 404, 'reference_not_found'),
    (503, 503, 'dependency_unavailable'),
])
async def test_rfq_reference_failure_does_not_save(api, mockserver, status, expected_status, code):
    incoming, value = await setup_rfq(api)
    value['quotes'] = [quote()]

    @mockserver.handler('/api/v1/financial-labels/get')
    def unavailable_label(request):
        return mockserver.make_response(
            status=status, json={'error': 'unavailable', 'message': 'Reference unavailable'})

    response = await api.post(BASE + 'save', value, expected=expected_status)
    assert response['error'] == code
    assert (await api.post(BASE + 'list', {'id': incoming['id']}))['items'] == []


async def test_rfq_requires_active_responsible_before_saving(api, mockserver):
    incoming, value = await setup_rfq(api)

    @mockserver.json_handler('/api/organizations/employees/list')
    def missing_employee(request):
        return {'items': []}

    response = await api.post(BASE + 'save', value, expected=400)
    assert response['error'] == 'invalid_manager'
    assert (await api.post(BASE + 'list', {'id': incoming['id']}))['items'] == []


@pytest.mark.parametrize('kind', ['rfqs', 'proposals'])
async def test_inquiry_variant_limit_allows_last_variant_and_existing_edits(api, pgsql, kind):
    from test_proposals import draft

    incoming, value = await (setup_rfq(api) if kind == 'rfqs' else draft(api))
    path = '/api/v1/sales/' + kind + '/save'
    await api.post(path, value)
    table = 'sales_rfqs' if kind == 'rfqs' else 'sales_proposals'
    columns = 'organization_id, inquiry_id, id, revision, document'
    projection = "organization_id, inquiry_id, seed.id, 1, jsonb_set(document, '{input,id}', to_jsonb(seed.id::text))"
    if kind == 'proposals':
        columns += ', status'
        projection += ', status'
    with pgsql['sales'].cursor() as cursor:
        cursor.execute(f"""
            INSERT INTO {table} ({columns})
            SELECT {projection}
            FROM {table}
            CROSS JOIN (SELECT gen_random_uuid() AS id FROM generate_series(1, 98)) AS seed
            WHERE {table}.id = %s::uuid
        """, (value['id'],))
    await api.post(path, {**value, 'id': str(uuid4())})
    result = await api.post(path, {**value, 'id': str(uuid4())}, expected=409)
    assert result['error'] == ('rfq_limit' if kind == 'rfqs' else 'proposal_limit')
    updated = await api.post(path, {**value, 'expected_revision': 1, 'title': 'Исправленный'})
    assert updated['item']['revision'] == 2


async def test_rfq_contains_inquiry_route_plan(api):
    incoming = inquiry()
    segment = {'id': str(uuid4()), 'type': 'international_road',
               'plan': {'origin_name': 'Роттердам', 'destination_name': 'Москва',
                        'departure_date': '2030-01-10', 'arrival_date': '2030-01-15'}}
    incoming['route_segments'] = [segment]
    await api.post('/api/v1/sales/inquiries/save', incoming)
    saved = (await api.post(BASE+'save', {
        'id': str(uuid4()), 'inquiry_id': incoming['id'], 'route_segment_id': segment['id'],
        'title': 'Авто', 'responsible_subject': 'author', 'status': 'in_progress',
        'quotes': [], 'expected_revision': 0,
    }))['item']
    assert saved['route_segment'] == segment


@pytest.mark.parametrize('another_rfq', [False, True])
async def test_proposal_rejects_competing_service_quotes(api, another_rfq):
    incoming, value = await setup_rfq(api)
    value.update(quotes=[quote(), quote(15000)], status='ready')
    await api.post(BASE + 'save', value)
    second = copy.deepcopy(value)
    if another_rfq:
        second['id'] = str(uuid4())
        await api.post(BASE + 'save', second)
    lines = []
    for rfq, option in [(value, value['quotes'][0]), (second, second['quotes'][1])]:
        lines.append({
            'id': str(uuid4()), 'label_id': LABEL, 'unit': 'transportation',
            'quantity_milli': 1000, 'sale': option['lines'][0]['price'],
            'quote_source': {
                'rfq_id': rfq['id'], 'revision': 1, 'quote_id': option['id'],
                'line_id': option['lines'][0]['id'],
            },
        })
    proposal = {
        'id': str(uuid4()), 'inquiry_id': incoming['id'], 'expected_revision': 0,
        'title': 'Проверка альтернатив', 'calculation_date': '2026-11-08', 'lines': lines,
    }
    result = await api.post('/api/v1/sales/proposals/save', proposal, expected=400)
    assert result['error'] == 'duplicate_quote_service'
    proposal['lines'] = [lines[1]]
    saved = (await api.post('/api/v1/sales/proposals/save', proposal))['item']
    assert len(saved['lines']) == 1
    assert saved['lines'][0]['purchase']['net_minor'] == 15000


@pytest.mark.parametrize('action', ['offer', 'accept'])
async def test_quote_expiration_checked_on_proposal_action(api, mocked_time, action):
    incoming, value = await setup_rfq(api)
    value.update(quotes=[quote()], status='ready')
    value['quotes'][0]['valid_until'] = '2026-11-09'
    await api.post(BASE + 'save', value)
    q = value['quotes'][0]
    proposal = {
        'id': str(uuid4()), 'inquiry_id': incoming['id'], 'expected_revision': 0,
        'title': 'Море', 'calculation_date': '2026-11-08',
        'lines': [{'id': str(uuid4()), 'label_id': LABEL, 'unit': 'transportation',
                   'quantity_milli': 1000, 'sale': q['lines'][0]['price'],
                   'quote_source': {'rfq_id': value['id'], 'revision': 1,
                                    'quote_id': q['id'], 'line_id': q['lines'][0]['id']}}],
    }
    saved = (await api.post('/api/v1/sales/proposals/save', proposal))['item']
    mocked_time.set(datetime.fromisoformat('2026-11-09T23:59:59Z'))
    if action == 'accept':
        saved = (await api.post('/api/v1/sales/proposals/action', {
            'id': proposal['id'], 'expected_revision': saved['revision'], 'action': 'offer',
        }))['item']
    mocked_time.set(datetime.fromisoformat('2026-11-10T00:00:00Z'))
    error = await api.post('/api/v1/sales/proposals/action', {
        'id': proposal['id'], 'expected_revision': saved['revision'], 'action': action,
    }, expected=400)
    assert error['error'] == 'quote_expired'
    current = (await api.post('/api/v1/sales/proposals/list', {'id': incoming['id']}))['items'][0]
    assert current['revision'] == saved['revision']
    assert current['status'] == saved['status']


async def test_minimum_purchase_uses_net_cost_and_current_snapshot(api):
    incoming, value = await setup_rfq(api)
    net = quote(10000)
    gross = quote(11000)
    gross['lines'][0]['price'].update(price_mode='gross', vat_mode='rate', vat_rate_basis_points=2200)
    net['valid_until'] = gross['valid_until'] = '2026-11-08'
    expired = quote(1)
    expired['valid_until'] = '2026-11-07'
    value.update(status='ready', quotes=[net, gross, expired])
    await api.post(BASE + 'save', value)
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert result['selected'] == [{
        'rfq_id': value['id'], 'revision': 1, 'quote_id': gross['id'],
        'line_id': gross['lines'][0]['id'],
    }]
    assert result['gaps'] == []
    assert result['items'][0]['revision'] == 1
    assert result['items'][0]['input']['quotes'][1]['lines'][0]['price'] == gross['lines'][0]['price']
    await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    }, user='other', expected=404)
    await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    }, roles=['sales.write'], expected=403)


@pytest.mark.parametrize('reason', ['volume', 'expired'])
async def test_minimum_purchase_reports_incomparable_or_expired_services(api, reason):
    incoming, value = await setup_rfq(api)
    first, second = quote(10000), quote(11000)
    if reason == 'volume':
        second['lines'][0]['quantity_milli'] = 2000
    else:
        first['valid_until'] = second['valid_until'] = '2026-11-07'
    value.update(status='ready', quotes=[first, second])
    await api.post(BASE + 'save', value)
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert result['selected'] == []
    assert result['gaps'][0]['segment'] == value['route_segment_id']
    assert result['gaps'][0]['reason'] == reason


async def test_minimum_purchase_reports_segments_without_ready_quotes(api):
    incoming, value = await setup_rfq(api)
    await api.post(BASE + 'save', value)
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert result['items'] == []
    assert result['selected'] == []
    assert result['gaps'] == [{'segment': value['route_segment_id'], 'name': '', 'reason': 'missing'}]


async def test_minimum_purchase_compares_separate_rfqs_without_saving_proposal(api):
    incoming, first = await setup_rfq(api)
    first.update(status='ready', quotes=[quote(15000)])
    await api.post(BASE + 'save', first)
    second = {**first, 'id': str(uuid4()), 'quotes': [quote(10000)]}
    await api.post(BASE + 'save', second)
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert len(result['selected']) == 1
    assert result['selected'][0]['rfq_id'] == second['id']
    assert len(result['items']) == 2
    assert (await api.post('/api/v1/sales/proposals/list', {'id': incoming['id']}))['items'] == []


async def test_minimum_purchase_does_not_select_quotes_for_removed_route_segment(api):
    incoming, value = await setup_rfq(api)
    value.update(status='ready', quotes=[quote()])
    await api.post(BASE + 'save', value)
    segment = {'id': str(uuid4()), 'type': 'sea'}
    incoming.update(expected_revision=1, route_segments=[segment])
    await api.post('/api/v1/sales/inquiries/save', incoming)
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase',
        'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert result['items'] == []
    assert result['selected'] == []
    assert result['gaps'] == [{'segment': segment['id'], 'name': '', 'reason': 'missing'}]


@pytest.mark.parametrize('strategy', [None, 'fastest'])
async def test_proposal_suggestion_requires_supported_strategy(api, strategy):
    incoming, _ = await setup_rfq(api)
    body = {'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08'}
    if strategy is not None:
        body['strategy'] = strategy
    await api.post('/api/v1/sales/proposals/suggest', body, expected=400)


async def test_minimum_purchase_keeps_volume_gap_priority_when_cheaper_currency_differs(api):
    incoming, value = await setup_rfq(api)
    baseline, other_currency, other_volume = quote(10000), quote(8000), quote(5000)
    other_currency['lines'][0]['price']['currency'] = 'RUB'
    other_volume['lines'][0]['quantity_milli'] = 2000
    value.update(status='ready', quotes=[baseline, other_currency, other_volume])
    await api.post(BASE + 'save', value)
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase', 'inquiry_id': incoming['id'],
        'calculation_date': '2026-11-08',
    })
    assert result['selected'] == []
    assert result['gaps'][0]['reason'] == 'volume'


async def test_suggestion_compares_currencies_and_returns_audit_prices(api, mockserver):
    incoming, value = await setup_rfq(api)
    usd, rub = quote(10000), quote(800000)
    rub['lines'][0]['price']['currency'] = 'RUB'
    value.update(status='ready', quotes=[usd, rub])
    await api.post(BASE + 'save', value)
    calls = []
    @mockserver.json_handler('/api/v1/exchange-rates/get')
    def rates(request):
        calls.append(request.json)
        return {'date': request.json['date'], 'source': 'cbr', 'rate_millionths': 90000000}
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase', 'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert result['selected'][0]['quote_id'] == rub['id']
    assert result['reporting_currency'] == 'RUB'
    assert {p['currency']: p['reporting_net_minor'] for p in result['prices']} == {'USD': 900000, 'RUB': 800000}
    assert calls == [{'date': '2026-11-08', 'from_currency': 'USD', 'to_currency': 'RUB'}]


async def test_suggestion_does_not_choose_partial_result_when_rates_fail(api, mockserver):
    incoming, value = await setup_rfq(api)
    value.update(status='ready', quotes=[quote()])
    await api.post(BASE + 'save', value)
    @mockserver.handler('/api/v1/exchange-rates/get')
    def rates(request):
        return mockserver.make_response(status=503)
    error = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase', 'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    }, expected=503)
    assert error['error'] == 'dependency_unavailable'


async def test_suggestion_loads_each_currency_once_and_skips_expired_currency(api, mockserver):
    incoming, value = await setup_rfq(api)
    first, second, expired = quote(10000), quote(9000), quote(1)
    expired['valid_until'] = '2026-11-07'
    expired['lines'][0]['price']['currency'] = 'EUR'
    value.update(status='ready', quotes=[first, second, expired])
    await api.post(BASE + 'save', value)
    calls = []
    @mockserver.json_handler('/api/v1/exchange-rates/get')
    def rates(request):
        calls.append(request.json['from_currency'])
        return {'date': request.json['date'], 'source': 'cbr', 'rate_millionths': 90000000}
    result = await api.post('/api/v1/sales/proposals/suggest', {
        'strategy': 'minimum_purchase', 'inquiry_id': incoming['id'], 'calculation_date': '2026-11-08',
    })
    assert calls == ['USD']
    assert result['selected'][0]['quote_id'] == second['id']
    assert len(result['prices']) == 2
