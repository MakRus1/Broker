"""Вход проходит через настоящую проверку JWT; бизнес-сервисы мокируются на HTTP-границе."""

from uuid import uuid4
import pytest

ID = str(uuid4())
CUSTOMER = str(uuid4())
SHIPMENT = {
    'id': ID,
    'revision': 1,
    'number': 'S-1',
    'customer_id': '33333333-3333-4333-8333-333333333333',
    'reference': 'Тест',
    'shipment_date': '2026-10-22',
    'status': 'Новая',
    'route_segments': [],
}
ITEM = {
    'id': ID,
    'revision': 1,
    'shipment_id': ID,
    'container_type_code': '40HC',
    'container_ownership': 'COC',
    'planned_quantity': 5,
    'created_quantity': 0,
    'excess_quantity': 0,
    'available_quantity': 5,
}
PLAN = {key: value for key,value in ITEM.items() if key not in {'available_quantity','created_quantity','excess_quantity'}}

TRANSPORTATION = {
    'type': 'container',
    'hazardous': False,
    'id': ID,
    'container_number': 'CSQU3054383',
    'revision': 1,
    'shipment_id': ID,
    'item_id': ID,
    'container_type_code': '40HC',
    'container_ownership': 'COC',
    'route_segments': [],
}

COUNTERPARTY = {
    'own_company': False,
    'id': ID,
    'name': 'Клиент',
    'revision': 1,
    'archived': False,
    'country_code': None,
    'tax_id': None,
    'registration_id': None,
    'legal_name': None,
    'legal_address': None,
    'roles': [],
    'contacts': [],
}


BANK_ACCOUNT = {
    'id': ID, 'counterparty_id': ID, 'name': 'Основной', 'number': '40702810000000000001',
    'currency': 'RUB', 'bank_name': 'Банк', 'bic': '044525225', 'swift': None,
    'iban': None, 'correspondent_account': None, 'is_primary': True, 'archived': False, 'revision': 1,
}


CONTRACT = {
    'id': ID, 'own_company_id': ID, 'counterparty_id': CUSTOMER, 'number':'Д-1',
    'contract_date':'2026-10-30','valid_until':None,'currency':'RUB',
    'own_bank_account_id':None,'counterparty_bank_account_id':None,
    'payment_delay_days':30,'note':None,'archived':False,'revision':1,
}


FINANCIAL_LABEL = {
    'id':ID,'name':'Фрахт','direction':'both','unit':'container','currency':'USD',
    'vat_mode':'rate','vat_rate_basis_points':0,'note':None,'archived':False,'revision':1,
}


SERVICE_CHARGE = {
    'id': ID, 'shipment_id': ID, 'transportation_id': None, 'label_id': ID,
    'label_name': 'Фрахт', 'direction': 'income', 'unit': 'container',
    'counterparty_id': CUSTOMER,
    'contract_id': None, 'quantity_milli': 1500,
    'price_minor': 12000, 'price_mode': 'gross', 'currency': 'RUB',
    'vat_mode': 'rate', 'vat_rate_basis_points': 2000,
    'net_minor': 15000, 'vat_minor': 3000, 'total_minor': 18000,
    'note': None, 'archived': False, 'revision': 1,
}
SERVICE_CHARGE.update(service_date='2026-10-30',invoice_currency='RUB',
    invoice_rate={'date':'2026-10-30','rate_millionths':1000000,'source':'identity'},
    invoice_net_minor=15000,invoice_vat_minor=3000,invoice_total_minor=18000)
SERVICE_CHARGE_SAVE = {key:value for key,value in SERVICE_CHARGE.items()
              if key not in ('label_name','net_minor','vat_minor','total_minor','revision','invoice_rate','invoice_net_minor','invoice_vat_minor','invoice_total_minor')}
SERVICE_CHARGE_SAVE['expected_revision'] = 0
SERVICE_CHARGE_SAVE['manual_invoice_rate_millionths'] = None
SERVICE_CHARGE_SUMMARY = {'own':[{'currency':'RUB','income_minor':'18000','expense_minor':'0'}],
                 'transportations':[], 'combined':[{'currency':'RUB','income_minor':'18000','expense_minor':'0'}]}


INVOICE = {
    'id':ID,'direction':'outgoing','number':'ИС-1','invoice_date':'2026-10-30',
    'due_date':None,'own_company_id':ID,'counterparty_id':CUSTOMER,
    'own_bank_account_id':None,'counterparty_bank_account_id':None,
    'contract_id':None,'currency':'RUB','note':None,
    'archived':False,'revision':1,'net_minor':15000,'vat_minor':3000,'total_minor':18000,
}
INVOICE_SAVE={key:value for key,value in INVOICE.items() if key not in
              ('revision','net_minor','vat_minor','total_minor')}
INVOICE_SAVE.update(service_charge_ids=[ID],expected_revision=0)

PAYMENT = {key: value for key,value in INVOICE.items() if key in ('id','number','own_company_id','counterparty_id','own_bank_account_id','counterparty_bank_account_id','currency','note','archived','revision')}
PAYMENT.update(kind='receipt',payment_date='2026-10-30',amount_minor=20000,purpose='Оплата услуг')
PAYMENT_SAVE={key:value for key,value in PAYMENT.items() if key not in ('revision',)}
PAYMENT_SAVE.update(expected_revision=0,allocations=[{'invoice_id':ID,'amount_minor':18000}])
PAYMENT_DETAILS={'payment':PAYMENT,'allocations':PAYMENT_SAVE['allocations'],'allocated_minor':18000,'unallocated_minor':2000}

@pytest.mark.parametrize(
    'path,body,result,status',
    [
        ('payments/payment-candidates',{'invoice_id':ID,'limit':40},{'items':[{'payment':PAYMENT,'unallocated_minor':2000}],'next_after':None},200),
        ('payments/invoice-balance',{'id':ID,'limit':1,'after':{'payment_date':'2026-10-29','id':CUSTOMER}},{'invoice':INVOICE,'paid_minor':10000,'outstanding_minor':8000,'payments':[{'payment':PAYMENT,'amount_minor':5000}],'next_after':{'payment_date':PAYMENT['payment_date'],'id':PAYMENT['id']}},200),
        ('payments/invoice-balance',{'id':ID},{'invoice':INVOICE,'paid_minor':10000,'outstanding_minor':8000,'payments':[]},200),
        ('payments/invoice-candidates',{'kind':'receipt','own_company_id':ID,'counterparty_id':CUSTOMER,'currency':'RUB','limit':40},{'items':[{'invoice':INVOICE,'paid_minor':10000,'outstanding_minor':8000,'payments':[]}],'next_after':None},200),
        ('payments/filter-values',{'registry':{'kind':'receipt','sort':'id','descending':False,'limit':50}},{'fields':[],'values':[]},200),
        ('invoices/detach-service-charge',{'invoice_id':ID,'service_charge_id':ID},{'invoice':INVOICE,'charges':[SERVICE_CHARGE]},200),
        ('invoices/add-service-charge',{'invoice_id':ID,'service_charge_id':ID,'expected_revision':1},{'invoice':INVOICE,'charges':[SERVICE_CHARGE]},200),
        ('service-charges/get',{'id':ID},{'charge':SERVICE_CHARGE},200),
        ('service-charges/filter-values',{'registry':{'sort':'service_date','descending':True,'limit':50}},{'fields':[],'values':[]},200),
        ('invoices/filter-values',{'registry':{'direction':'incoming','sort':'id','descending':False,'limit':50}},{'fields':[],'values':[]},200),
        ('service-charges/history',{'id':ID,'limit':30},{'items':[{'actor':'issuer#author','actor_name':'Автор','action':'update','id':7,'entity':'service_charge','entity_id':ID,'revision':2,'occurred_at':'2026-10-31T12:00:00+00:00','changes':[{'field':'note','kind':'text','before':['Было'],'after':['Стало']}]}]},200),
        ('invoices/history',{'id':ID,'limit':30},{'items':[{'actor':'issuer#author','actor_name':'Автор','action':'update','id':7,'entity':'invoice','entity_id':ID,'revision':2,'occurred_at':'2026-10-31T12:00:00+00:00','changes':[{'field':'note','kind':'text','before':['Было'],'after':['Стало']}]}]},200),
        ('payments/history',{'id':ID,'limit':30},{'items':[{'actor':'issuer#author','actor_name':'Автор','action':'update','id':7,'entity':'payment','entity_id':ID,'revision':2,'occurred_at':'2026-10-31T12:00:00+00:00','changes':[{'field':'note','kind':'text','before':['Было'],'after':['Стало']}]}]},200),
        ('invoices/print-data',{'id':ID,'revision':1},{'invoice':INVOICE,'charges':[SERVICE_CHARGE],'contract_number':'Д-1','supplier':{'name':'Компания','tax_id':None,'kpp':None,'registration_id':None,'legal_address':None},'customer':{'name':'Компания','tax_id':None,'kpp':None,'registration_id':None,'legal_address':None}},200),
        ('invoices/list',{'direction':'outgoing','sort':'invoice_date','limit':50,'filters':[{'field':'total_minor','money':[{'currency':'RUB','number':{'op':'between','value':100,'to':500}},{'currency':'USD'}]}]},{'items':[]},200),
        ('invoices/filter-values',{'registry':{'direction':'outgoing','sort':'id','descending':False,'limit':50}},{'fields':[{'id':'total_minor','kind':'money','sortable':True,'case_insensitive':False,'scale':2,'currency_field':'currency'}],'values':[]},200),
        ('service-charges/save', SERVICE_CHARGE_SAVE, {'charge':SERVICE_CHARGE},200),
        ('exchange-rates/get',{'from_currency':'USD','to_currency':'RUB','date':'2026-10-30'},{'date':'2026-10-30','rate_millionths':90000000,'source':'cbr'},200),
        ('finance/settings/get',{}, {'outgoing_number_template':'ИС-{sequence}/{yyyy}','incoming_number_template':'ВС-{sequence}/{yyyy}','reset_numbers_yearly':False,'reporting_currency':'USD','revision':1},200),
        ('financial-labels/get',{'id':ID},{'label':FINANCIAL_LABEL},200),
        ('financial-labels/list',{}, {'items':[FINANCIAL_LABEL]},200),
        ('financial-labels/save',{**{key:value for key,value in FINANCIAL_LABEL.items() if key!='revision'},'expected_revision':0},{'label':FINANCIAL_LABEL},200),
        ('sales/settings',{}, {'revision':1,'stages':[],'inquiry_number_template':'REQ-{sequence}/{yyyy}','reset_number_yearly':True},200),
        ('sales/cards/get',{'id':ID},{'item':{'id':ID,'organization_id':ID,'customer_id':CUSTOMER,'manager_subject':'author','stage_id':ID,'revision':1}},200),
        ('sales/cards/filter-values',{'registry':{'sort':'id','limit':50,'descending':False},'limit':40},{'fields':[],'values':[]},200),
        ('contracts/get', {'id':ID}, {'contract':CONTRACT},200),
        ('shipments/history', {'shipment_id':ID,'before':9,'limit':20}, {'items':[{'id':8,'entity':'shipment_item','entity_id':ID,'action':'update_item','actor':'https://issuer.example#author','occurred_at':'2026-11-08T12:00:00+00:00','revision':2,'changes':[{'field':'planned_quantity','kind':'number','before':['5'],'after':['3']}]}]},200),
        ('contracts/history', {'id':ID,'before':5,'limit':20}, {'items':[{'id':4,'action':'update_contract','actor':'https://issuer.example#author','occurred_at':'2026-11-08T12:00:00+00:00','revision':2,'changes':[{'field':'payment_delay_days','kind':'number','before':['30'],'after':['0']},{'field':'counterparty_id','kind':'ref','lookup':'counterparties','before':[ID],'after':[CUSTOMER]}]}]},200),
        ('contracts/save', {**{key:value for key,value in CONTRACT.items() if key != 'revision'},'expected_revision':0}, {'contract':CONTRACT},200),
        ('counterparties/bank-accounts/list', {'counterparty_id': ID}, {'items':[BANK_ACCOUNT]}, 200),
        ('counterparties/bank-accounts/save', {**{key:value for key,value in BANK_ACCOUNT.items() if key != 'revision'}, 'expected_revision':0}, {'account':BANK_ACCOUNT}, 200),
        (
            'counterparties/create',
            {'id': ID, 'name': 'Клиент'},
            {'counterparty': COUNTERPARTY},
            201,
        ),
        ('counterparties/list', {}, {'items': [COUNTERPARTY]}, 200),
        ('counterparties/get', {'id': ID}, {'counterparty': COUNTERPARTY}, 200),
        (
            'counterparties/update',
            {
                'id': ID,
                'expected_revision': 1,
                'name': 'Клиент',
                'roles': ['agent'],
                'contacts': [{'name': 'Анна', 'position': None, 'email': None, 'phone': None}],
                'legal_name': None,
            },
            {'counterparty': COUNTERPARTY},
            200,
        ),
        (
            'counterparties/set-archived',
            {'id': ID, 'expected_revision': 1, 'archived': True},
            {'counterparty': {**COUNTERPARTY, 'revision': 2, 'archived': True}},
            200,
        ),
        (
            'shipments/create',
            {'customer_id': '33333333-3333-4333-8333-333333333333', 'idempotency_key': ID},
            {'shipment': SHIPMENT},
            201,
        ),
        (
            'shipments/list',
            {'route_filters': [{'filters': [{'field': 'mode', 'values': ['sea']}]}]},
            {'items': []},
            200,
        ),
        (
            'shipments/filter-values',
            {'scope': 'route', 'group': 0, 'field': 'mode', 'registry': {
                'sort': 'id', 'descending': False, 'limit': 50,
                'route_filters': [{'filters': [{'field': 'mode', 'values': ['sea']}]}],
            }},
            {'fields': [], 'values': [{'value': 'sea', 'label': 'sea'}]},
            200,
        ),
        (
            'shipments/update',
            {'shipment_id': ID, 'expected_revision': 1, 'reference': 'Тест'},
            {'shipment': SHIPMENT},
            200,
        ),
        (
            'shipment-items/add',
            {
                'shipment_id': ID,
                'expected_plan_revision': 1,
                'container_type_code': '40HC',
                'container_ownership': 'COC',
                'planned_quantity': 5,
                'idempotency_key': ID,
            },
            {'item': PLAN},
            201,
        ),
        (
            'shipments/settings',
            {},
            {
                'customer_logist': None,
                'number_template': 'S-{sequence}',
                'reset_number_yearly': False,
                'statuses': ['Новая'],
                'route_types': ['sea'],
                'planned_containers': True,
            },
            200,
        ),
        (
            'shipments/dictionaries',
            {},
            {
                'incoterms': [{'code': 'FOB', 'name': 'FOB'}],
                'carriage_terms': [],
                'loading': [],
                'route_types': [{'code': 'sea', 'name': 'Море'}],
            },
            200,
        ),
        (
            'organizations/employees/list',
            {'query': 'Иван'},
            {'items': [{'subject': 'employee-1', 'display_name': 'Иванов Иван', 'username': 'ivanov'}]},
            200,
        ),
        (
            'shipments/cargo-suggestions',
            {'customer_id': '33333333-3333-4333-8333-333333333333', 'query': 'груз'},
            {'items': ['Груз']},
            200,
        ),
        (
            'shipments/cargo-suggestions/remove',
            {'customer_id': '33333333-3333-4333-8333-333333333333', 'value': 'Груз'},
            {'deleted': True},
            200,
        ),
        (
            'shipment-items/list',
            {'shipment_id': ID},
            {'items': [ITEM], 'unplanned_items': [], 'plan_revision': 3},
            200,
        ),
        (
            'shipment-items/update',
            {'item_id': ID, 'expected_revision': 1, 'planned_quantity': 5},
            {'item': PLAN},
            200,
        ),
        (
            'shipment-items/create-transportations',
            {'item_id': ID, 'expected_revision': 1, 'quantity': 3, 'idempotency_key': ID},
            {'item': PLAN, 'transportation_ids': [ID]},
            201,
        ),
        (
            'transportations/get',
            {'transportation_id': ID},
            {'transportation': TRANSPORTATION},
            200,
        ),
    ],
)
async def test_typed_proxy(browser, mockserver, path, body, result, status):
    await browser.sign_in()

    endpoint = '/api/' + path if path.startswith('organizations/') else '/api/v1/' + path

    @mockserver.json_handler(endpoint)
    def upstream(request):
        assert request.headers['Authorization'].startswith('Bearer ')
        assert 'broker_web' not in request.headers.get('Cookie', '')
        for key, value in body.items():
            assert request.json[key] == value
        return mockserver.make_response(status=status, json=result)

    response = await browser.post(endpoint, body)
    assert response.status == status, response.text
    assert response.json() == result


OWN_COMPANY = ID
RECIPIENT = SHIPMENT['customer_id']
NAMES = {OWN_COMPANY: 'Своя компания', CUSTOMER: 'Клиент', RECIPIENT: 'Получатель'}
CARD = {'id':ID,'organization_id':ID,'customer_id':CUSTOMER,'manager_subject':'author','stage_id':ID,'revision':1}
INQUIRY = {'id':ID,'organization_id':ID,'customer_id':CUSTOMER,'manager_subject':'author','number':'ENQ-1',
           'revision':1,'status':'draft','route_segments':[],'converting':False,'shipment_id':ID}
CHARGE_INVOICE = {'service_charge_id':ID,'invoice_id':ID,'number':'ИС-1','direction':'outgoing',
                  'invoice_date':'2026-10-30','read_only':False}
SETTLEMENT = {'paid_minor':0,'outstanding_minor':INVOICE['total_minor'],'payment_status':'unpaid','overdue_days':0}
PARTY_NAMES = {'counterparty_name':'Клиент','own_company_name':'Своя компания'}


# Строки реестров BFF: сущность сервиса и подписи ссылок из соседних справочников.
@pytest.mark.parametrize(
    'path,upstream,expected',
    [
        ('payments/list', {'items':[PAYMENT]}, [{**PAYMENT, **PARTY_NAMES}]),
        ('invoices/list', {'items':[{'invoice':INVOICE, **SETTLEMENT}]},
         [{**INVOICE, **SETTLEMENT, **PARTY_NAMES}]),
        ('contracts/list', {'items':[CONTRACT]}, [{**CONTRACT, **PARTY_NAMES}]),
        ('shipments/list', {'items':[SHIPMENT]}, [{**SHIPMENT, 'customer_name':'Получатель'}]),
        ('sales/cards/list', {'items':[CARD]}, [{**CARD, 'customer_name':'Клиент'}]),
        ('sales/inquiries/list', {'items':[INQUIRY]},
         [{**INQUIRY, 'customer_name':'Клиент', 'shipment_number':'S-1'}]),
        ('service-charges/registry', {'items':[SERVICE_CHARGE], 'invoices':[CHARGE_INVOICE]},
         [{**SERVICE_CHARGE, 'invoice':CHARGE_INVOICE, 'counterparty_name':'Клиент', 'shipment_number':'S-1'}]),
        ('transportations/list', {'items':[TRANSPORTATION]},
         [{**TRANSPORTATION, 'shipment_number':'S-1', 'customer_name':'Получатель'}]),
    ],
)
async def test_registry_rows_include_reference_labels(browser, mockserver, path, upstream, expected):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/' + path)
    def listing(request):
        return upstream

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        ids = request.json['filters'][0]['values']
        assert request.json['limit'] == len(ids)
        return {'items': [{**COUNTERPARTY, 'id': id, 'name': NAMES[id]} for id in ids]}

    if path != 'shipments/list':
        @mockserver.json_handler('/api/v1/shipments/list')
        def shipments(request):
            assert request.json['filters'] == [{'field': 'id', 'values': [ID]}]
            return {'items': [SHIPMENT]}

    response = await browser.post('/api/v1/' + path, {})
    assert response.status == 200, response.text
    assert response.json() == {'items': expected}
    assert listing.times_called == 1


@pytest.mark.parametrize('status', [403, 500])
async def test_registry_rows_without_counterparty_directory(browser, mockserver, status):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/contracts/list')
    def listing(request):
        return {'items': [CONTRACT]}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        return mockserver.make_response(status=status, json={'error': 'failure', 'message': 'Ошибка'})

    response = await browser.post('/api/v1/contracts/list', {})
    assert response.status == 200, response.text
    # Без права чтения и при сбое справочника строки приходят без подписей.
    assert response.json() == {'items': [CONTRACT]}


# Карточка поставки получает названия клиента и получателя рядом с поставкой.
@pytest.mark.parametrize('status', [200, 403, 500])
async def test_shipment_card_includes_party_names(browser, mockserver, status):
    await browser.sign_in()
    shipment = {**SHIPMENT, 'recipient_id': CUSTOMER}
    names = {shipment['customer_id']: 'Клиент', CUSTOMER: 'Получатель'}

    @mockserver.json_handler('/api/v1/shipments/get')
    def get(request):
        assert request.json == {'shipment_id': ID}
        return {'shipment': shipment}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        if status != 200:
            return mockserver.make_response(status=status, json={'error': 'failure', 'message': 'Ошибка'})
        ids = request.json['filters'][0]['values']
        assert sorted(ids) == sorted(names)
        return {'items': [{**COUNTERPARTY, 'id': id, 'name': names[id]} for id in ids]}

    response = await browser.post('/api/v1/shipments/get', {'shipment_id': ID})
    assert response.status == 200, response.text
    expected = {'shipment': shipment}
    if status == 200:
        expected.update(customer_name='Клиент', recipient_name='Получатель')
    assert response.json() == expected
    assert counterparties.times_called == 1


async def test_csrf_and_upstream_errors(browser, mockserver):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/shipments/list')
    def upstream(request):
        return mockserver.make_response(
            status=403, json={'error': 'forbidden', 'message': 'Нет доступа'}
        )

    assert (
        await browser.post('/api/v1/shipments/list', {}, headers={'Origin': 'http://untrusted'})
    ).status == 403
    assert upstream.times_called == 0
    response = await browser.post('/api/v1/shipments/list', {})
    assert response.status == 403
    assert response.json()['message'] == 'Нет доступа'


async def test_admin_cookie_does_not_authenticate_web(service_client, browser):
    await browser.sign_in()
    response = await service_client.get(
        '/api/session',
        headers={'Cookie': browser.cookie.replace('broker_web=', 'broker_admin=')},
        cookies={'broker_web': ''},
    )
    assert response.status == 401


@pytest.mark.parametrize(
    'path,limit', [('shipments', 50), ('transportations', 50), ('counterparties', 100)]
)
async def test_converted_request_defaults(browser, mockserver, path, limit):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/' + path + '/list')
    def upstream(request):
        expected = {'limit': limit, 'sort': 'id', 'descending': False}
        assert request.json == expected
        return {'items': []}

    response = await browser.post('/api/v1/' + path + '/list', {})
    assert response.status == 200, response.text
    assert upstream.times_called == 1


@pytest.mark.parametrize('mode', ['road', 'rail', 'sea'])
@pytest.mark.parametrize('ownership', ['SOC', 'COC'])
async def test_converted_transportation_with_route(browser, mockserver, mode, ownership):
    await browser.sign_in()
    transportation = {
        **TRANSPORTATION,
        'container_ownership': ownership,
        'route_segments': [
            {
                'id': str(uuid4()),
                'mode': mode,
                'plan': {
                    'origin_name': 'Шанхай',
                    'origin_country': 'CN',
                    'destination_name': 'Владивосток',
                    'destination_country': 'RU',
                    'departure_date': '2026-10-21',
                    'arrival_date': '2026-10-23',
                },
                'contractor_id': str(uuid4()),
                'actual_departure_at': '2026-10-21T11:00:00+00:00',
            }
        ],
    }

    @mockserver.json_handler('/api/v1/transportations/get')
    def upstream(request):
        assert request.json == {'transportation_id': ID}
        return {'transportation': transportation}

    response = await browser.post('/api/v1/transportations/get', {'transportation_id': ID})
    assert response.status == 200, response.text
    assert response.json() == {'transportation': transportation}


@pytest.mark.parametrize(
    'path,body,result',
    [
        (
            'transportation-routes/save',
            {
                'transportation_id': ID,
                'route_segment_id': ID,
                'expected_revision': 1,
                'contractor_id': CUSTOMER,
                'sea_unloading_date': '2026-10-24',
            },
            {'transportation': TRANSPORTATION},
        ),
        (
            'transportation-actuals/record',
            {
                'transportation_id': ID,
                'expected_revision': 2,
                'route_segment_id': ID,
                'event_kind': 'arrival',
                'occurred_at': '2026-10-23T10:00:00+00:00',
            },
            {'transportation': TRANSPORTATION},
        ),
        (
            'transportation-actuals/correct',
            {
                'transportation_id': ID,
                'expected_revision': 3,
                'route_segment_id': ID,
                'event_kind': 'departure',
                'occurred_at': '2026-10-21T11:00:00+00:00',
                'reason': 'Уточнение',
            },
            {'transportation': TRANSPORTATION},
        ),
        (
            'transportations/history',
            {'transportation_id': ID, 'before': 10, 'limit': 5},
            {
                'items': [
                    {
                        'id': 9,
                        'action': 'correct_actual',
                        'actor': 'issuer#subject',
                        'actor_name': 'Логист',
                        'occurred_at': '2026-10-21T11:00:00+00:00',
                        'reason': 'Уточнение',
                        'event_kind': 'departure',
                        'route_segment_id': ID,
                        'revision': 4,
                        'route_segments': TRANSPORTATION['route_segments'],
                        'changes': [
                            {'field': 'hazardous', 'kind': 'flag', 'before': ['false'], 'after': ['true']}
                        ],
                    }
                ]
            },
        ),
    ],
)
async def test_transportation_commands_and_history(browser, mockserver, path, body, result):
    await browser.sign_in()

    endpoint = '/api/' + path if path.startswith('organizations/') else '/api/v1/' + path

    @mockserver.json_handler(endpoint)
    def upstream(request):
        assert request.json == body
        assert request.headers['Authorization'].startswith('Bearer ')
        return result

    response = await browser.post(endpoint, body)
    assert response.status == 200, response.text
    assert response.json() == result


@pytest.mark.parametrize('patch', [{}, {'legal_name': None}, {'legal_name': 'Новое имя'}])
async def test_counterparty_patch_presence(browser, mockserver, patch):
    await browser.sign_in()
    body = {'id': ID, 'expected_revision': 1, 'name': 'Клиент', **patch}

    @mockserver.json_handler('/api/v1/counterparties/update')
    def upstream(request):
        assert request.json == body
        return {'counterparty': COUNTERPARTY}

    response = await browser.post('/api/v1/counterparties/update', body)
    assert response.status == 200, response.text
    assert response.json()['counterparty']['legal_name'] is None


@pytest.mark.parametrize('legacy', [False, True])
async def test_counterparty_history_proxy_preserves_changes(browser, mockserver, legacy):
    await browser.sign_in()
    event = {
        'id': 42,
        'action': 'update_counterparty',
        'actor': 'issuer#subject',
        'occurred_at': '2026-10-21T12:00:00+00:00',
        'revision': 1,
        'changes': [{'field': 'name', 'kind': 'text', 'after': ['Старое имя']}],
    }
    if not legacy:
        event.update(
            actor_name='Автор',
            revision=2,
            changes=[
                {'field': 'name', 'kind': 'text', 'before': ['До изменения'], 'after': ['Клиент']},
                {'field': 'logist', 'kind': 'code', 'lookup': 'employees', 'before': [], 'after': ['subject']},
                {'field': 'contacts', 'kind': 'list', 'before': [], 'after': ['Иван · ivan@example.com']},
            ],
        )
    expected = {'items': [event]}

    @mockserver.json_handler('/api/v1/counterparties/history')
    def upstream(request):
        assert request.json == {'id': ID, 'before': 100, 'limit': 20}
        assert request.headers['Authorization'].startswith('Bearer ')
        return expected

    response = await browser.post(
        '/api/v1/counterparties/history', {'id': ID, 'before': 100, 'limit': 20}
    )
    assert response.status == 200, response.text
    assert response.json() == expected


async def test_registry_lookup_proxy(browser, mockserver):
    await browser.sign_in()
    result = {
        'items': [
            {
                'name': 'Компания',
                'legal_name': None,
                'tax_id': '7707083893',
                'kpp': '773601001',
                'registration_id': None,
                'legal_address': 'Москва',
                'status': 'ACTIVE',
            }
        ]
    }

    @mockserver.json_handler('/api/v1/counterparties/lookup')
    def upstream(request):
        assert request.json == {'tax_id': '7707083893'}
        assert request.headers['Authorization'].startswith('Bearer ')
        return result

    response = await browser.post('/api/v1/counterparties/lookup', {'tax_id': '7707083893'})
    assert response.status == 200, response.text
    assert response.json() == result


@pytest.mark.parametrize(
    'claims,expected',
    [
        (
            {
                'family_name': 'Иванов',
                'given_name': 'Иван',
                'middle_name': 'Иванович',
                'name': 'Иван Иванович Иванов',
            },
            'Иванов Иван Иванович',
        ),
        ({'name': 'Анна Петрова'}, 'Анна Петрова'),
        ({}, 'author'),
    ],
)
async def test_session_uses_profile_name(browser, oidc, claims, expected):
    oidc['claims'].update(claims)
    session = await browser.sign_in()
    assert session['display_name'] == expected


async def test_transportation_registry_reads_each_directory_once(browser, mockserver):
    await browser.sign_in()
    second = {**TRANSPORTATION, 'id': str(uuid4())}
    body = {'filters': [{'field': 'shipment_id', 'values': [ID]}]}

    @mockserver.json_handler('/api/v1/transportations/list')
    def transportations(request):
        assert request.json['filters'] == body['filters']
        return {'items': [TRANSPORTATION, second]}

    @mockserver.json_handler('/api/v1/shipments/list')
    def shipments(request):
        assert request.headers['Authorization'].startswith('Bearer ')
        assert request.json['filters'] == [{'field': 'id', 'values': [ID]}]
        assert request.json['limit'] == 1
        return {'items': [SHIPMENT]}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        assert request.json['filters'] == [{'field': 'id', 'values': [RECIPIENT]}]
        assert request.json['limit'] == 1
        return {'items': [{**COUNTERPARTY, 'id': RECIPIENT}]}

    response = await browser.post('/api/v1/transportations/list', body)
    assert response.status == 200, response.text
    labels = {'shipment_number': 'S-1', 'customer_name': 'Клиент'}
    assert response.json() == {'items': [{**TRANSPORTATION, **labels}, {**second, **labels}]}
    assert transportations.times_called == 1
    assert shipments.times_called == 1
    assert counterparties.times_called == 1


@pytest.mark.parametrize('status', [403, 500])
async def test_transportation_registry_keeps_rows_without_references(browser, mockserver, status):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/transportations/list')
    def transportations(request):
        return {'items': [TRANSPORTATION]}

    @mockserver.json_handler('/api/v1/shipments/list')
    def shipments(request):
        return mockserver.make_response(
            status=status, json={'error': 'failure', 'message': 'Ошибка'}
        )

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        return {'items': []}

    response = await browser.post('/api/v1/transportations/list', {})
    assert response.status == 200, response.text
    assert response.json() == {'items': [TRANSPORTATION]}
    assert counterparties.times_called == 0


async def test_transportation_registry_passes_unexpected_client_error(browser, mockserver):
    # Неожиданный 4xx соседа не маскируется под «не загрузилось»: Web BFF
    # передаёт его браузеру как есть, как и для остальных ручек.
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/transportations/list')
    def transportations(request):
        return {'items': [TRANSPORTATION]}

    @mockserver.json_handler('/api/v1/shipments/list')
    def shipments(request):
        return mockserver.make_response(status=400, json={'error': 'bad', 'message': 'Ошибка'})

    response = await browser.post('/api/v1/transportations/list', {})
    assert response.status == 400, response.text
    assert response.json() == {'error': 'bad', 'message': 'Ошибка'}


@pytest.mark.parametrize('status', [403, 500])
async def test_transportation_registry_keeps_numbers_without_customers(browser, mockserver, status):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/transportations/list')
    def transportations(request):
        return {'items': [TRANSPORTATION]}

    @mockserver.json_handler('/api/v1/shipments/list')
    def shipments(request):
        return {'items': [SHIPMENT]}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        return mockserver.make_response(
            status=status, json={'error': 'failure', 'message': 'Ошибка'}
        )

    response = await browser.post('/api/v1/transportations/list', {})
    assert response.status == 200, response.text
    assert response.json() == {'items': [{**TRANSPORTATION, 'shipment_number': 'S-1'}]}


async def test_registry_query_and_cursor_are_forwarded(browser, mockserver):
    await browser.sign_in()
    cursor = {'id': ID, 'text_value': 'mscu1234567', 'scope': 'a' * 64}
    body = {
        'limit': 10,
        'sort': 'container_number',
        'descending': True,
        'cursor': cursor,
        'filters': [
            {'field': 'container_number', 'query': '123'},
            {'field': 'type', 'values': ['container', 'air']},
            {'field': 'container_type', 'values': ['40HC']},
            {'field': 'hazardous', 'values': ['false']},
        ],
    }

    @mockserver.json_handler('/api/v1/transportations/list')
    def upstream(request):
        assert request.json == body
        return {'items': [], 'next_cursor': cursor}

    response = await browser.post('/api/v1/transportations/list', body)
    assert response.status == 200
    assert response.json()['next_cursor'] == cursor


@pytest.mark.parametrize(
    'path,body,cursor',
    [
        (
            'shipments',
            {
                'sort': 'shipment_date',
                'descending': True,
                'filters': [
                    {'field': 'number', 'query': 'S-'},
                    {'field': 'cargo_description', 'query': 'сталь'},
                    {'field': 'status', 'values': ['Новая']},
                    {
                        'field': 'shipment_date',
                        'date_from': '2026-01-01',
                        'date_to': '2026-01-31',
                    },
                ],
            },
            {'id': ID, 'scope': 'a' * 64, 'date_value': '2026-01-15'},
        ),
        (
            'counterparties',
            {
                'sort': 'name',
                'descending': False,
                'filters': [
                    {'field': 'id', 'values': [ID]},
                    {'field': 'search', 'query': 'alpha'},
                    {'field': 'roles', 'values': ['customer']},
                    {'field': 'country_code', 'values': ['RU']},
                ],
            },
            {'id': ID, 'scope': 'a' * 64, 'text_value': 'alpha'},
        ),
    ],
)
async def test_registry_filters_and_typed_cursors(browser, mockserver, path, body, cursor):
    await browser.sign_in()
    body = {**body, 'limit': 10, 'cursor': cursor}

    @mockserver.json_handler('/api/v1/' + path + '/list')
    def upstream(request):
        assert request.json == body
        return {'items': [], 'next_cursor': cursor}

    response = await browser.post('/api/v1/' + path + '/list', body)
    assert response.status == 200
    assert response.json()['next_cursor'] == cursor


@pytest.mark.parametrize('service',['shipments','transportations','counterparties','contracts','financial-labels'])
async def test_registry_filters_and_metadata_are_proxied(browser,mockserver,service):
    await browser.sign_in()
    path=f'/api/v1/{service}/filter-values'
    field='name' if service in ('counterparties','financial-labels') else 'number' if service in ('shipments','contracts') else 'container_number'
    result = {
        'fields': [{
            'id': field,
            'kind': 'values',
            'sortable': True,
            'case_insensitive': True,
        }],
        'values': [{'value': 'abc2', 'label': 'ABC2'}],
        'next_after': 'abc2',
    }
    @mockserver.json_handler(path)
    def upstream(request):
        assert request.json['registry']['filters']==[{'field':field,'values':['ABC2','ABC10']}]
        assert request.json['candidates']==['ABC2','ABC10']
        return result
    response=await browser.post(path,{'registry':{'filters':[{'field':field,'values':['ABC2','ABC10']}]},'field':field,'candidates':['ABC2','ABC10']})
    assert response.status==200,response.text
    assert response.json()==result


async def test_route_filter_groups_and_metadata(browser, mockserver):
    await browser.sign_in()
    groups=[{'filters':[{'field':'mode','values':['rail']},{'field':'destination_station','values':[ID]}]}]
    @mockserver.json_handler('/api/v1/transportations/list')
    def listing(request):
        assert request.json['route_filters']==groups
        return {'items':[]}
    response=await browser.post('/api/v1/transportations/list',{'route_filters':groups})
    assert response.status==200
    @mockserver.json_handler('/api/v1/transportations/filter-values')
    def values(request):
        assert request.json['registry']['route_filters']==groups
        assert request.json['group']==0
        assert request.json['scope']=='route'
        return {
            'fields': [{
                'id': 'destination_station',
                'kind': 'values',
                'sortable': False,
                'case_insensitive': False,
                'lookup': 'route_locations',
            }],
            'values': [{'value': ID, 'label': 'Москва'}],
        }
    response=await browser.post('/api/v1/transportations/filter-values',{'scope':'route','registry':{'route_filters':groups},'group':0,'field':'destination_station'})
    assert response.status==200
    assert response.json()['values']==[{'value':ID,'label':'Москва'}]


async def test_contract_registry_dates_and_cursor(browser,mockserver):
    await browser.sign_in()
    cursor={'id':ID,'scope':'a'*64,'date_value':'2026-10-30'}
    body={'sort':'valid_until','descending':True,'limit':10,'cursor':cursor,'filters':[
        {'field':'own_company_id','values':[ID]},
        {'field':'contract_date','date_from':'2026-10-01','date_to':'2026-10-31'},
        {'field':'valid_until','empty':False},
    ]}
    @mockserver.json_handler('/api/v1/contracts/list')
    def upstream(request):
        assert request.json == body
        return {'items':[],'next_cursor':cursor}
    response=await browser.post('/api/v1/contracts/list',body)
    assert response.status==200,response.text
    assert response.json()['next_cursor']==cursor

async def test_counterparty_settlements_proxy(browser, mockserver):
    await browser.sign_in()
    body = {'counterparty_id': CUSTOMER, 'own_company_id': ID, 'currency': 'RUB'}
    result = {'totals': [{
        'currency': 'RUB', 'receivable_minor': '9007199254740993', 'payable_minor': '0',
        'overdue_receivable_minor': '100', 'overdue_payable_minor': '0',
        'unallocated_receipts_minor': '200', 'unallocated_disbursements_minor': '0',
    }]}

    @mockserver.json_handler('/api/v1/counterparty-settlements/get')
    def upstream(request):
        assert request.json == body
        return result

    response = await browser.post('/api/v1/counterparty-settlements/get', body)
    assert response.status == 200
    assert response.json() == result


CONTRACT_ID = '44444444-4444-4444-8444-444444444444'
CHARGE_WITH_CONTRACT = {**SERVICE_CHARGE, 'contract_id': CONTRACT_ID}
INVOICE_WITH_CONTRACT = {**INVOICE, 'contract_id': CONTRACT_ID}
CARD_LABELS = {ID: 'Своя компания', CUSTOMER: 'Клиент', CONTRACT_ID: 'Д-7'}


# Карточки финансов получают подписи ссылок одним списком labels рядом с данными.
@pytest.mark.parametrize(
    'path,body,upstream,labels',
    [
        ('invoices/get', {'id': ID}, {'invoice': INVOICE_WITH_CONTRACT, 'charges': [SERVICE_CHARGE]},
         [ID, CUSTOMER, CONTRACT_ID]),
        ('invoices/save', INVOICE_SAVE, {'invoice': INVOICE_WITH_CONTRACT, 'charges': [SERVICE_CHARGE]},
         [ID, CUSTOMER, CONTRACT_ID]),
        ('payments/get', {'id': ID}, PAYMENT_DETAILS, [ID, CUSTOMER]),
        ('payments/save', PAYMENT_SAVE, PAYMENT_DETAILS, [ID, CUSTOMER]),
        ('invoices/service-charge-candidates',
         {'direction': 'outgoing', 'counterparty_id': CUSTOMER, 'currency': 'RUB', 'contract_id': None,
          'invoice_id': None, 'after': None, 'limit': 50},
         {'items': [SERVICE_CHARGE], 'next_after': None}, [CUSTOMER]),
        ('service-charges/list',
         {'scope': {'shipment_id': ID, 'transportation_id': None}, 'after': None, 'limit': 50,
          'include_archived': False},
         {'items': [CHARGE_WITH_CONTRACT], 'next_after': None, 'summary': SERVICE_CHARGE_SUMMARY,
          'invoices': [], 'reporting': {'currency': 'RUB', 'summary': SERVICE_CHARGE_SUMMARY, 'missing_rates': []}},
         [CUSTOMER, CONTRACT_ID]),
    ],
)
async def test_finance_cards_include_reference_labels(browser, mockserver, path, body, upstream, labels):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/' + path)
    def card(request):
        assert request.json == body
        return upstream

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        ids = request.json['filters'][0]['values']
        return {'items': [{**COUNTERPARTY, 'id': id, 'name': CARD_LABELS[id]} for id in ids]}

    @mockserver.json_handler('/api/v1/contracts/list')
    def contracts(request):
        ids = request.json['filters'][0]['values']
        assert request.json['limit'] == len(ids)
        return {'items': [{**CONTRACT, 'id': id, 'number': CARD_LABELS[id]} for id in ids]}

    response = await browser.post('/api/v1/' + path, body)
    assert response.status == 200, response.text
    result = response.json()
    received = sorted(result.pop('labels'), key=lambda item: item['id'])
    assert received == sorted(({'id': id, 'label': CARD_LABELS[id]} for id in labels), key=lambda item: item['id'])
    assert result == upstream
    assert counterparties.times_called == 1
    assert contracts.times_called == (1 if CONTRACT_ID in labels else 0)


@pytest.mark.parametrize('status', [403, 500])
async def test_finance_card_without_counterparty_directory(browser, mockserver, status):
    await browser.sign_in()

    @mockserver.json_handler('/api/v1/payments/get')
    def card(request):
        return PAYMENT_DETAILS

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        return mockserver.make_response(status=status, json={'error': 'failure', 'message': 'Ошибка'})

    response = await browser.post('/api/v1/payments/get', {'id': ID})
    assert response.status == 200, response.text
    # Без права и при сбое справочника карточка открывается без подписей.
    assert response.json() == {**PAYMENT_DETAILS, 'labels': []}


async def test_reconciliation_names_own_companies(browser, mockserver):
    await browser.sign_in()
    body = {'counterparty_id': CUSTOMER, 'date_from': '2026-01-01', 'date_to': '2026-10-31'}
    operation = {'id': ID, 'kind': 'outgoing_invoice', 'date': '2026-10-30', 'number': 'ИС-1',
                 'own_company_id': ID, 'currency': 'RUB', 'debit_minor': '100',
                 'credit_minor': '0', 'balance_minor': '100'}

    @mockserver.json_handler('/api/v1/counterparty-reconciliation/get')
    def upstream(request):
        return {'totals': [], 'operations': [operation]}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        assert request.json['filters'] == [{'field': 'id', 'values': [ID]}]
        return {'items': [{**COUNTERPARTY, 'id': ID, 'name': 'Своя компания'}]}

    response = await browser.post('/api/v1/counterparty-reconciliation/get', body)
    assert response.status == 200, response.text
    assert response.json()['labels'] == [{'id': ID, 'label': 'Своя компания'}]


async def test_reconciliation_proxy(browser, mockserver):
    await browser.sign_in()
    body = {'counterparty_id': CUSTOMER, 'date_from': '2026-01-01', 'date_to': '2026-10-31'}
    result = {'totals': [{'currency': 'RUB', 'opening_minor': '9007199254740993', 'debit_minor': '100', 'credit_minor': '200', 'closing_minor': '9007199254740893'}], 'operations': []}

    @mockserver.json_handler('/api/v1/counterparty-reconciliation/get')
    def upstream(request):
        assert request.json == body
        return result

    response = await browser.post('/api/v1/counterparty-reconciliation/get', body)
    assert response.status == 200
    assert response.json() == {**result, 'labels': []}

@pytest.mark.parametrize('path,source', [
    ('service-charges', 'service_charge'),
    ('invoices', 'invoice'),
    ('payments', 'payment'),
])
async def test_financial_history_keeps_money_and_subjects(browser, mockserver, path, source):
    await browser.sign_in()
    result = dict(items=[dict(id=42, entity=source, entity_id=ID, revision=2,
        occurred_at='2026-10-31T12:00:00+00:00', actor='issuer#author', action='update_invoice',
        changes=[
            dict(field='direction', kind='code', before=['income'], after=['expense']),
            dict(field='archived', kind='flag', before=['false'], after=['true']),
            dict(field='total_minor', kind='money', scale=2, before=['10000 RUB'], after=['12000 RUB']),
            dict(field='counterparty_id', kind='ref', lookup='counterparties',
                 subject=dict(entity='service_charge', id=CUSTOMER), before=[ID], after=[CUSTOMER]),
        ])])
    endpoint = f'/api/v1/{path}/history'

    @mockserver.json_handler(endpoint)
    def upstream(request):
        assert request.json['before'] == 100
        return mockserver.make_response(status=200, json=result)

    response = await browser.post(endpoint, dict(id=ID, limit=30, before=100))
    assert response.status == 200, response.text
    assert response.json() == result


async def test_sales_session_can_open_inbox_without_shipment_permission(browser, mockserver):
    organization = '11111111-1111-4111-8111-111111111111'

    @mockserver.json_handler('/api/organizations/access')
    def access(request):
        assert request.json == {}
        return {'organization_id': organization, 'permissions': ['sales.read']}

    @mockserver.json_handler('/api/v1/notifications/list')
    def inbox(request):
        assert request.json['organization_id'] == organization
        return {'items': []}

    session = await browser.sign_in()
    assert session['permissions'] == ['sales.read']
    response = await browser.post('/api/notifications/list', {'organization_id': organization})
    assert response.status == 200
    assert response.json() == {'items': []}


async def test_session_refreshes_display_name_from_organizations(browser, mockserver):
    display_name = 'Имя из Organizations'

    @mockserver.json_handler('/api/organizations/profile')
    def profile(request):
        return {'display_name': display_name}

    session = await browser.sign_in()
    assert session['display_name'] == display_name

    display_name = 'Обновлённое имя'
    response = await browser.get('/api/session')
    assert response.status == 200
    assert response.json()['display_name'] == display_name


@pytest.mark.parametrize('service', [
    'shipments', 'transportations', 'counterparties', 'contracts', 'financial-labels',
    'service-charges', 'invoices', 'payments',
])
@pytest.mark.parametrize('status', [401, 403])
async def test_filter_metadata_preserves_auth_errors(browser, mockserver, service, status):
    await browser.sign_in()
    path = f'/api/v1/{service}/filter-values'
    error = {
        'error': 'unauthorized' if status == 401 else 'forbidden',
        'message': 'Нет доступа к реестру',
    }

    @mockserver.json_handler(path)
    def upstream(request):
        return mockserver.make_response(status=status, json=error)

    registry = {}
    if service == 'payments':
        registry['kind'] = 'receipt'
    elif service == 'invoices':
        registry['direction'] = 'incoming'
    response = await browser.post(path, {'registry': registry})
    assert response.status == status, response.text
    assert response.json() == error


async def test_inquiry_contact_and_counterparty_contact_ids_are_preserved(browser, mockserver):
    await browser.sign_in()
    contact_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    person = {'id': contact_id, 'name': 'Анна', 'position': 'Менеджер', 'email': 'anna@example.test', 'phone': '+79991234567'}

    @mockserver.json_handler('/api/v1/counterparties/get')
    def customer(request):
        return {'counterparty': {**COUNTERPARTY, 'contacts': [person]}}

    response = await browser.post('/api/v1/counterparties/get', {'id': COUNTERPARTY['id']})
    assert response.status == 200, response.text
    assert response.json()['counterparty']['contacts'] == [person]

    @mockserver.json_handler('/api/v1/sales/inquiries/save')
    def save(request):
        assert request.json['contact_id'] == contact_id
        return {'item': {'id': ID, 'organization_id': ID, 'customer_id': CUSTOMER, 'manager_subject': 'author',
                         'number': 'ENQ-1', 'revision': 1, 'status': 'draft', 'route_segments': [],
                         'converting': False, 'contact_id': contact_id}}

    response = await browser.post('/api/v1/sales/inquiries/save', {
        'id': ID, 'customer_id': CUSTOMER, 'manager_subject': 'author', 'expected_revision': 0,
        'status': 'draft', 'route_segments': [], 'contact_id': contact_id,
    })
    assert response.status == 200, response.text
    assert response.json()['item']['contact_id'] == contact_id


async def test_container_catalog_reads_active_groups_without_shipments(
    browser, service_client, dynamic_config,
):
    path = '/api/v1/container-catalog'
    assert (await browser.get(path)).status == 401
    await browser.sign_in()
    dynamic_config.set(CONTAINER_CATALOG={
        '20DC': {'name': '20 Dry', 'iso_codes': ['22G1'], 'active': False},
        '40HC': {'name': '40 High Cube', 'iso_codes': ['45G1'], 'active': True},
    })
    await service_client.update_server_state()
    response = await browser.get(path)
    assert response.status == 200
    assert response.json() == {
        'items': [{'code': '40HC', 'name': '40 High Cube', 'iso_codes': ['45G1']}],
    }


@pytest.mark.parametrize('iso_code', ['45G1', None])
async def test_transportation_iso_update_preserves_value_or_explicit_clear(browser, mockserver, iso_code):
    await browser.sign_in()
    path = '/api/v1/transportations/update'
    body = {
        'transportation_id': ID,
        'expected_revision': 1,
        'type': 'container',
        'hazardous': False,
        'container_type_code': '40HC',
        'container_iso_code': iso_code,
    }
    item = {**TRANSPORTATION, 'revision': 2}
    if iso_code is not None:
        item['container_iso_code'] = iso_code

    @mockserver.json_handler(path)
    def upstream(request):
        assert request.json == body
        return {'transportation': item}

    response = await browser.post(path, body)
    assert response.status == 200, response.text
    assert response.json() == {'transportation': item}


async def test_shipment_route_progress_proxy(browser, mockserver):
    await browser.sign_in()
    path = '/api/v1/transportations/shipment-route-progress'
    query = {'shipment_id': ID}
    result = {'total': 3, 'current': [{'route_segment_id': ID, 'quantity': 1}]}

    @mockserver.json_handler(path)
    def upstream(request):
        assert request.json == query
        return result

    response = await browser.post(path, query)
    assert response.status == 200, response.text
    assert response.json() == result


@pytest.mark.parametrize('operation, body', [('list', {}), ('filter-values', {'registry': {}})])
@pytest.mark.parametrize('headers', [{}, {'Retry-After': '7'}])
async def test_transportation_limit_before_handler(browser, mockserver, operation, body, headers):
    await browser.sign_in()
    path = '/api/v1/transportations/' + operation

    @mockserver.handler(path)
    def limited(request):
        return mockserver.make_response(status=429, response=b'', headers=headers)

    response = await browser.post(path, body)
    assert response.status == 429, response.text
    assert response.json() == {
        'error': 'rate_limited', 'message': 'Слишком много запросов к реестру перевозок',
    }
    # В platform::http::Response нет заголовков. Срок повтора не подставляем.
    assert 'Retry-After' not in response.headers
    assert limited.times_called == 1


@pytest.mark.parametrize('operation, body', [('list', {}), ('filter-values', {'registry': {}})])
@pytest.mark.parametrize('status, expected', [(400, 400), (403, 403), (503, 503), (500, 503),
                                              (429, 503), (200, 503)])
async def test_transportation_non_limit_errors(browser, mockserver, operation, body, status, expected):
    await browser.sign_in()
    path = '/api/v1/transportations/' + operation

    @mockserver.json_handler(path)
    def upstream(request):
        # Непустой 429 и ответ 200 без данных нарушают контракт Logistics.
        return mockserver.make_response(status=status, json={'error': 'invalid', 'message': 'Ошибка'})

    response = await browser.post(path, body)
    assert response.status == expected, response.text
    assert upstream.times_called == 1


async def test_charge_registry_keeps_row_on_transportation_limit(browser, mockserver):
    await browser.sign_in()
    charge = {**SERVICE_CHARGE, 'transportation_id': ID}

    @mockserver.json_handler('/api/v1/service-charges/registry')
    def charges(request):
        return {'items': [charge], 'invoices': [CHARGE_INVOICE]}

    @mockserver.json_handler('/api/v1/counterparties/list')
    def counterparties(request):
        return {'items': [{**COUNTERPARTY, 'id': CUSTOMER, 'name': 'Клиент'}]}

    @mockserver.json_handler('/api/v1/shipments/list')
    def shipments(request):
        return {'items': [SHIPMENT]}

    @mockserver.handler('/api/v1/transportations/list')
    def containers(request):
        return mockserver.make_response(status=429, response=b'')

    response = await browser.post('/api/v1/service-charges/registry', {})
    assert response.status == 200, response.text
    assert response.json() == {'items': [{
        **charge, 'invoice': CHARGE_INVOICE, 'counterparty_name': 'Клиент', 'shipment_number': 'S-1',
    }]}
    assert charges.times_called == containers.times_called == 1
