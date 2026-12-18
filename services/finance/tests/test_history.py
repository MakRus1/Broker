"""История: изменения полей в общем формате, связи в обе стороны, пагинация и границы доступа."""
from uuid import uuid4
import pytest
from test_invoices import invoice, saved_entry, invoice_references
from test_payments import payment, allocation, billed
from test_service_charges import references, scope, charge

async def history(api, kind, id, **changes):
    return await api.post(f'/api/v1/{kind}/history', dict(id=id, limit=50, **changes))

def fields(event):
    """Изменения события: поле (с предметом «entity.id.field») → (до, после)."""
    result = {}
    for item in event['changes']:
        subject = item.get('subject')
        key = f"{subject['entity']}.{subject['id']}.{item['field']}" if subject else item['field']
        result[key] = (item.get('before'), item.get('after'))
    return result

def change(event, field):
    return next(item for item in event['changes'] if item['field'] == field and 'subject' not in item)

async def test_service_charge_money_keeps_currency_in_one_value(api, charge):
    body, item = await saved_entry(api, charge)
    await api.post('/api/v1/service-charges/save', {**body, 'expected_revision':1, 'price_minor':12345, 'note':'Уточнён тариф'})
    result = await history(api, 'service-charges', item['id'])
    assert [e['revision'] for e in result['items']] == [2, 1]
    event = result['items'][0]
    assert event['entity'] == 'service_charge' and event['action'] == 'update_service_charge'
    assert event['actor'].endswith('#author')
    assert event['actor_name'] == 'author'
    assert fields(event)['price_minor'] == (['10000 RUB'], ['12345 RUB'])
    assert change(event, 'price_minor')['kind'] == 'money'
    assert change(event, 'price_minor')['scale'] == 2
    assert fields(event)['note'] == ([], ['Уточнён тариф'])
    assert 'note' not in fields(result['items'][1])
    assert change(result['items'][1], 'counterparty_id')['lookup'] == 'counterparties'

async def test_service_assignment_and_removal_are_visible_from_service(api, charge, invoice_references):
    _, item = await saved_entry(api, charge)
    document = invoice([item['id']])
    await api.post('/api/v1/invoices/save', document)
    included = (await history(api, 'service-charges', item['id']))['items']
    assert (included[0]['entity'], included[0]['entity_id']) == ('invoice', document['id'])
    assert fields(included[0]) == {'invoice': ([], [document['id']])}
    assert change(included[0], 'invoice')['lookup'] == 'invoices'
    await api.post('/api/v1/invoices/detach-service-charge', dict(invoice_id=document['id'], service_charge_id=item['id']))
    events = (await history(api, 'service-charges', item['id']))['items']
    assert fields(events[0]) == {'invoice': ([document['id']], [])}
    own_only = await api.post('/api/v1/service-charges/history', dict(id=item['id'],limit=50), roles=['finance.read_service_charges','shipments.read','transportations.read','counterparties.read','organizations.read_employees', 'transport_locations.read', 'finance.read_calculation_settings'])
    assert [e['entity'] for e in own_only['items']] == ['service_charge']

async def test_invoice_lines_are_changes_with_subject(api, charge, invoice_references):
    body, item = await saved_entry(api, charge)
    document=invoice([item['id']])
    await api.post('/api/v1/invoices/save', document)
    await api.post('/api/v1/service-charges/save', {**body,'expected_revision':1,'price_minor':20000})
    events=(await history(api,'invoices',document['id']))['items']
    changed=fields(events[0])
    assert changed['total_minor']==(['12000 RUB'],['24000 RUB'])
    assert changed[f"service_charge.{item['id']}.price_minor"]==(['10000 RUB'],['20000 RUB'])
    assert fields(events[1])[f"service_charge.{item['id']}.included"]==(None,['true'])

@pytest.mark.parametrize('direction,kind', [('outgoing','receipt'),('incoming','disbursement')])
async def test_payment_allocation_changes_and_archive_appear_in_invoice_history(api, charge, invoice_references, direction, kind):
    _, item = await saved_entry(api, charge, direction='income' if direction=='outgoing' else 'expense')
    document = {**invoice([item['id']]), 'direction':direction}
    await api.post('/api/v1/invoices/save', document)
    body=payment([allocation(document['id'],5000)],kind=kind)
    await api.post('/api/v1/payments/save',body)
    allocated = f"payment.{body['id']}.allocation"
    first=(await history(api,'invoices',document['id']))['items'][0]
    assert first['entity']=='payment'
    assert fields(first)=={allocated: ([], ['5000 RUB'])}
    await api.post('/api/v1/payments/save',{**body,'expected_revision':1,'allocations':[allocation(document['id'],8000)]})
    await api.post('/api/v1/payments/save',{**body,'expected_revision':2,'archived':True,'allocations':[allocation(document['id'],8000)]})
    events=(await history(api,'invoices',document['id']))['items']
    assert fields(events[0])[allocated]==(['8000 RUB'], [])
    assert fields(events[1])[allocated]==(['5000 RUB'], ['8000 RUB'])
    payments=(await history(api,'payments',body['id']))['items']
    assert fields(payments[0])[f"invoice.{document['id']}.allocation"]==(['8000 RUB'], [])
    assert fields(payments[0])['archived']==(['false'], ['true'])
    own_only = await api.post('/api/v1/invoices/history', dict(id=document['id'], limit=50), roles=[
        'finance.read_invoices', 'finance.read_service_charges', 'finance.read_calculation_settings',
        'shipments.read', 'transportations.read', 'transport_locations.read',
        'counterparties.read', 'counterparties.read_bank_accounts', 'contracts.read',
        'organizations.read_employees',
    ])
    assert [e['entity'] for e in own_only['items']]==['invoice']

async def test_changes_to_other_allocations_do_not_pollute_invoice_history(api, charge, invoice_references):
    first,_,_=await billed(api,charge)
    second,_,_=await billed(api,charge)
    body=payment([allocation(first['id'],1000),allocation(second['id'],1000)])
    await api.post('/api/v1/payments/save',body)
    await api.post('/api/v1/payments/save',{**body,'expected_revision':1,'allocations':[allocation(first['id'],1000),allocation(second['id'],2000)]})
    events=(await history(api,'invoices',first['id']))['items']
    assert [(e['entity'],e['revision']) for e in events]==[('payment',1),('invoice',1)]

async def test_paging_does_not_lose_equal_time_events(api, charge, invoice_references, pgsql):
    document,body,_=await billed(api,charge)
    for revision in range(1,4):
        await api.post('/api/v1/service-charges/save',{**body,'expected_revision':revision,'price_minor':10000+revision})
    with pgsql['finance'].cursor() as c:
        c.execute("UPDATE change_log SET occurred_at = '2026-10-30T12:00:00Z'")
    expected=(await history(api,'invoices',document['id']))['items']
    query=dict(id=document['id'],limit=1)
    collected=[]
    while True:
        page=await api.post('/api/v1/invoices/history',query)
        collected.extend(page['items'])
        if len(page['items']) < query['limit']: break
        query['before']=page['items'][-1]['id']
    assert collected==expected
    assert len(collected)==4

@pytest.mark.parametrize('kind', ['service-charges','invoices','payments'])
async def test_history_permission_and_organization_boundaries(api, charge, invoice_references, kind):
    if kind=='service-charges': _, item=await saved_entry(api,charge); id=item['id']
    elif kind=='invoices': body=invoice([]); await api.post('/api/v1/invoices/save',body); id=body['id']
    else: body=payment(); await api.post('/api/v1/payments/save',body); id=body['id']
    query=dict(id=id,limit=50)
    await api.post(f'/api/v1/{kind}/history',query,user='other',expected=404)
    await api.post(f'/api/v1/{kind}/history',query,roles=[],expected=403)
    await api.post(f'/api/v1/{kind}/history',{**query,'id':str(uuid4())},expected=404)

async def test_legacy_missing_previous_snapshot_is_not_invented(api, charge, pgsql):
    body,item=await saved_entry(api,charge)
    await api.post('/api/v1/service-charges/save',{**body,'expected_revision':1,'note':'Изменено'})
    with pgsql['finance'].cursor() as c:
        c.execute('DELETE FROM change_log WHERE entity_id=%s::UUID AND revision=1',(item['id'],))
        c.execute("UPDATE change_log SET actor_name = '', snapshot = snapshot - 'invoice_rate' WHERE entity_id=%s::UUID",(item['id'],))
    event=(await history(api,'service-charges',item['id']))['items'][0]
    assert event['revision'] == 2
    assert 'actor_name' not in event
    assert fields(event)['note'] == (None, ['Изменено'])
    assert all('before' not in item for item in event['changes'])

async def test_failed_mutation_does_not_add_history(api, charge):
    body,item=await saved_entry(api,charge)
    before=await history(api,'service-charges',item['id'])
    await api.post('/api/v1/service-charges/save',{**body,'expected_revision':9},expected=409)
    assert await history(api,'service-charges',item['id'])==before

async def test_late_validation_rollback_does_not_leave_phantom_history(api, charge, invoice_references):
    document,body,_=await billed(api,charge)
    await api.post('/api/v1/payments/save',payment([allocation(document['id'],1000)]))
    before=await history(api,'service-charges',body['id'])
    await api.post('/api/v1/service-charges/save',{**body,'expected_revision':1,'price_minor':20000},expected=409)
    assert await history(api,'service-charges',body['id'])==before

async def test_history_has_codes_instead_of_localized_descriptions(api, charge):
    body, item = await saved_entry(api, charge)
    await api.post('/api/v1/service-charges/save', {**body, 'expected_revision': 1,
        'direction': 'expense', 'unit': 'ton', 'price_mode': 'gross', 'archived': True})
    events = (await history(api, 'service-charges', item['id']))['items']
    changed = fields(events[0])
    assert [event['action'] for event in events] == ['update_service_charge', 'create_service_charge']
    assert changed['direction'] == (['income'], ['expense'])
    assert change(events[0], 'direction')['kind'] == 'code'
    assert changed['unit'][1] == ['ton']
    assert changed['price_mode'][1] == ['gross']
    assert changed['archived'] == (['false'], ['true'])
    for event in events:
        assert 'title' not in event
        assert all('label' not in item for item in event['changes'])

@pytest.mark.parametrize('kind', ['service-charges', 'invoices', 'payments'])
async def test_archive_and_restore_are_flag_changes(api, charge, invoice_references, kind):
    if kind == 'service-charges':
        body, item = await saved_entry(api, charge)
        id = item['id']
    else:
        body = invoice([]) if kind == 'invoices' else payment()
        await api.post(f'/api/v1/{kind}/save', body)
        id = body['id']
    await api.post(f'/api/v1/{kind}/save', {**body, 'expected_revision': 1, 'archived': True})
    await api.post(f'/api/v1/{kind}/save', {**body, 'expected_revision': 2, 'archived': False})
    events = (await history(api, kind, id))['items']
    assert [fields(event).get('archived') for event in events] == [
        (['true'], ['false']), (['false'], ['true']), None]

async def test_missing_legacy_fields_are_not_filled_with_current_defaults(api, charge, pgsql):
    body, item = await saved_entry(api, charge)
    await api.post('/api/v1/service-charges/save', {**body, 'expected_revision': 1,
        'note': 'Дополнены условия'})
    with pgsql['finance'].cursor() as cursor:
        cursor.execute("""
            UPDATE change_log
            SET snapshot = snapshot - 'invoice_rate' - 'service_date' - 'price_mode'
            WHERE entity_id = %s::UUID AND revision = 1
        """, (item['id'],))
    events = (await history(api, 'service-charges', item['id']))['items']
    changed = fields(events[0])
    assert changed['invoice_rate.rate_millionths'] == ([], ['1000000'])
    assert change(events[0], 'invoice_rate.rate_millionths')['scale'] == 6
    assert changed['service_date'][0] == []
    assert changed['price_mode'][0] == []
    assert not {'invoice_rate.rate_millionths', 'invoice_rate.date', 'invoice_rate.source',
        'service_date', 'price_mode'} & fields(events[1]).keys()

async def test_stored_reference_name_is_not_a_change(api, charge, pgsql):
    body, item = await saved_entry(api, charge)
    await api.post('/api/v1/service-charges/save', {**body, 'expected_revision': 1,
        'note': 'Уточнение'})
    with pgsql['finance'].cursor() as cursor:
        cursor.execute("""
            UPDATE change_log
            SET snapshot = jsonb_set(snapshot, '{counterparty_name}', to_jsonb(%s::TEXT))
            WHERE entity_id = %s::UUID AND revision = 1
        """, ('Предыдущее название', item['id']))
    event = (await history(api, 'service-charges', item['id']))['items'][0]
    assert fields(event) == {'note': ([], ['Уточнение'])}


async def test_invoice_history_matches_each_saved_revision(api, charge, invoice_references, pgsql):
    body, item = await saved_entry(api, charge)
    document = invoice([])
    invoice_id = document['id']
    saved = await api.post('/api/v1/invoices/save', document)
    assignment = dict(invoice_id=invoice_id, service_charge_id=item['id'])
    added = await api.post('/api/v1/invoices/add-service-charge', {**assignment, 'expected_revision': 1})
    await api.post('/api/v1/service-charges/save', {**body, 'expected_revision': 1, 'price_minor': 20000})
    refreshed = await api.post('/api/v1/invoices/get', {'id': invoice_id})
    detached = await api.post('/api/v1/invoices/detach-service-charge', assignment)

    with pgsql['finance'].cursor() as cursor:
        cursor.execute('SELECT revision, action, actor_name, snapshot FROM change_log '
                       'WHERE entity = %s AND entity_id = %s ORDER BY id', ('invoice', invoice_id))
        assert cursor.fetchall() == [
            (revision, action, 'author', details)
            for revision, (action, details) in enumerate([('create_invoice', saved),
                ('include_service_charge', added), ('replace_service_charge', refreshed),
                ('detach_service_charge', detached)], start=1)
        ]


async def test_invoice_detach_rolls_back_if_history_write_fails(api, charge, invoice_references, pgsql):
    _, item = await saved_entry(api, charge)
    document = invoice([item['id']])
    saved = await api.post('/api/v1/invoices/save', document)
    with pgsql['finance'].cursor() as cursor:
        cursor.execute("ALTER TABLE change_log ADD CONSTRAINT reject_next_revision "
                       "CHECK (entity <> 'invoice' OR revision < 2)")
    try:
        await api.post('/api/v1/invoices/detach-service-charge',
                       dict(invoice_id=document['id'], service_charge_id=item['id']), expected=500)
        assert await api.post('/api/v1/invoices/get', {'id': document['id']}) == saved
        events = (await history(api, 'invoices', document['id']))['items']
        assert [event['revision'] for event in events] == [1]
    finally:
        with pgsql['finance'].cursor() as cursor:
            cursor.execute('ALTER TABLE change_log DROP CONSTRAINT reject_next_revision')
