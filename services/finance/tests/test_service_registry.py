"""Серверный реестр услуг: комбинации фильтров, стабильные страницы и фасеты."""
import pytest
from test_service_charges import charge, references, scope
from test_invoices import invoice, invoice_references

BASE = '/api/v1/service-charges/'

async def seed(api, charge):
    result=[]
    for date,price in [('2026-10-29',300),('2026-10-30',100),('2026-10-30',200)]:
        body=await charge(shipment_id=None,service_date=date,price_minor=price)
        result.append((await api.post(BASE+'save',body))['charge'])
    return result

@pytest.mark.parametrize('sort',['service_date','label_name','net_minor','vat_minor','total_minor','invoice_number'])
@pytest.mark.parametrize('descending',[False,True])
async def test_registry_pages_have_no_gaps_or_duplicates(api,charge,sort,descending):
    saved=await seed(api,charge)
    query={'sort':sort,'descending':descending,'limit':1}
    seen=[]
    for _ in range(4):
        page=await api.post(BASE+'registry',query)
        seen.extend(item['id'] for item in page['items'])
        if 'next_cursor' not in page: break
        query['cursor']=page['next_cursor']
    assert len(seen)==3 and set(seen)=={item['id'] for item in saved}
    expected=sorted(saved,key=lambda item:(item[sort] if sort in item else '',item['id']),reverse=descending)
    assert seen==[item['id'] for item in expected]

async def test_combined_filters_and_cursor_scope(api,charge):
    saved=await seed(api,charge)
    query={'sort':'service_date','limit':1,'filters':[
        {'field':'service_date','date_from':'2026-10-30','date_to':'2026-10-30'},
        {'field':'direction','values':['income']}, {'field':'currency','values':['RUB']}]}
    page=await api.post(BASE+'registry',query)
    assert page['items'][0]['id'] in {item['id'] for item in saved[1:]}
    await api.post(BASE+'registry',{**query,'cursor':page['next_cursor'],'descending':False},expected=400)
    assert (await api.post(BASE+'registry',query,user='other'))['items']==[]
    await api.post(BASE+'registry',{'sort':'unknown'},expected=400)
    await api.post(BASE+'registry',{'filters':[{'field':'unknown','query':'x'}]},expected=400)

async def test_invoice_filter_and_facets(api,charge,invoice_references):
    saved=await seed(api,charge)
    document=(await api.post('/api/v1/invoices/save',{**invoice([saved[0]['id']]),'number':'РЕЕСТР-42'}))['invoice']
    query={'filters':[{'field':'invoice_number','query':'естр-4'}]}
    page=await api.post(BASE+'registry',query)
    assert [item['id'] for item in page['items']]==[saved[0]['id']]
    assert page['invoices'][0]['invoice_id']==document['id']
    assert len((await api.post(BASE+'registry',{'filters':[{'field':'invoice_number','query':'ЕСТР-4'}]}))['items'])==1
    unassigned=await api.post(BASE+'registry',{'filters':[{'field':'invoice_number','empty':True}]})
    assert len(unassigned['items'])==2
    facets=await api.post(BASE+'filter-values',{'registry':query,'field':'direction'})
    assert facets['values']==[{'value':'income','label':'income'}]
    assert (await api.post(BASE+'filter-values',{'registry':query,'field':'direction'},user='other'))['values']==[]
    catalog=await api.post(BASE+'filter-values',{'registry':{}})
    assert all('label' not in field for field in catalog['fields'])
    assert {'service_date','counterparty_id','invoice_number','shipment_id','transportation_id'} <= {f['id'] for f in catalog['fields']}

@pytest.mark.parametrize('value', ['12x', '1.5', '9223372036854775808'])
async def test_numeric_cursor_is_rejected_before_query(api, charge, value):
    await seed(api, charge)
    query = {'sort': 'total_minor', 'limit': 1}
    page = await api.post(BASE + 'registry', query)
    cursor = {**page['next_cursor'], 'text_value': value}
    response = await api.post(BASE + 'registry', {**query, 'cursor': cursor}, expected=400)
    assert response['error'] == 'invalid_cursor'

async def test_money_filter_combines_currency_conditions(api, charge):
    saved = await seed(api, charge)
    usd = await charge(transportation_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        direction='expense', currency='USD', contract_id=None, price_minor=50)
    usd = (await api.post(BASE + 'save', usd))['charge']

    async def ids(*conditions):
        query = {'filters': [{'field': 'net_minor', 'money': list(conditions)}]}
        return {item['id'] for item in (await api.post(BASE + 'registry', query))['items']}

    rub = {'currency': 'RUB', 'number': {'op': 'gt', 'value': 150}}
    assert await ids(rub, {'currency': 'USD'}) == {saved[0]['id'], saved[2]['id'], usd['id']}
    assert await ids({'number': {'op': 'lt', 'value': 150}}) == {saved[1]['id'], usd['id']}
    assert await ids({'currency': 'USD', 'number': {'op': 'between', 'value': 60, 'to': 70}}) == set()
    legacy = {'filters': [{'field': 'net_minor', 'number': {'op': 'ge', 'value': 200}}]}
    assert len((await api.post(BASE + 'registry', legacy))['items']) == 2

    for invalid in [{'field': 'net_minor', 'money': [{}]},
                    {'field': 'quantity_milli', 'money': [{'currency': 'RUB'}]},
                    {'field': 'net_minor', 'money': [{'currency': 'rub'}]},
                    {'field': 'net_minor', 'money': [{'currency': 'RUB'}], 'empty': True}]:
        await api.post(BASE + 'registry', {'filters': [invalid]}, expected=400)
    catalog = await api.post(BASE + 'filter-values', {'registry': {}})
    net = next(field for field in catalog['fields'] if field['id'] == 'net_minor')
    assert net['kind'] == 'money' and net['currency_field'] == 'currency' and net['scale'] == 2
