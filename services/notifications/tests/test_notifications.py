import asyncio
import pytest
from conftest import ISSUER, ORGANIZATION, OTHER_ORGANIZATION

EVENT_PATH = '/api/internal/v1/events/publish'
LIST_PATH = '/api/v1/notifications/list'
READ_PATH = '/api/v1/notifications/mark-read'
SHIPMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'


def event(**changes):
    return {
        'organization_id': ORGANIZATION,
        'shipment_id': SHIPMENT,
        'revision': 2,
        'shipment_number': 'S-1042',
        'recipient_issuer': ISSUER,
        'recipient_subject': 'author',
        'actor_subject': 'colleague',
        **changes,
    }


@pytest.fixture
def publish(service_client, auth_key):
    async def call(body, *, client='logistics-dispatcher', roles=None, envelope_changes=None):
        token = auth_key.token('service-account-' + client,
            roles=['notifications.publish'] if roles is None else roles,
            claims={'azp': client})
        envelope = {'id': body['organization_id'] + ':' + body['shipment_id'] + ':' + str(body['revision']),
            'type': 'shipment.route_changed', 'version': 1,
            'organization_id': body['organization_id'],
            'payload': {key: value for key, value in body.items() if key != 'organization_id'}}
        envelope.update(envelope_changes or {})
        return await service_client.post(EVENT_PATH, json=envelope,
            headers={'Authorization': 'Bearer ' + token})
    return call


async def test_duplicate_after_processing_and_read(api, publish):
    assert (await publish(event())).status == 200
    result = await api.post(LIST_PATH, {'organization_id': ORGANIZATION})
    assert len(result['items']) == 1
    item = result['items'][0]
    assert item['entity_number'] == 'S-1042'
    assert item['event_type'] == 'shipment.route_changed'
    assert item['read'] is False
    assert await api.post(READ_PATH, {'organization_id': ORGANIZATION, 'ids': [item['id']]}) == {'updated': 1}
    assert await api.post(READ_PATH, {'organization_id': ORGANIZATION, 'ids': [item['id']]}) == {'updated': 0}
    # Событие уже обработано; поздний повтор не создаёт новое уведомление и не сбрасывает прочтение.
    assert (await publish(event())).status == 200
    items = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items']
    assert len(items) == 1 and items[0]['id'] == item['id'] and items[0]['read']
    assert (await publish(event(shipment_number='different'))).status == 409


async def test_parallel_retries(api, publish):
    results = await asyncio.gather(*(publish(event()) for _ in range(8)))
    assert all(result.status == 200 for result in results)
    assert len((await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items']) == 1


async def test_recipient_and_organization_isolation(api, publish):
    await publish(event())
    item = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'][0]
    assert (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}, user='colleague'))['items'] == []
    assert await api.post(READ_PATH, {'organization_id': ORGANIZATION, 'ids': [item['id']]}, user='colleague') == {'updated': 0}
    await api.post(LIST_PATH, {'organization_id': ORGANIZATION}, user='other', expected=403)
    assert (await api.post(LIST_PATH, {'organization_id': OTHER_ORGANIZATION}, user='other'))['items'] == []
    await api.post(LIST_PATH, {'organization_id': ORGANIZATION}, user='outsider', expected=403)


async def test_trusted_producer_only(publish):
    assert (await publish(event(), client='broker-web')).status == 403
    assert (await publish(event(), roles=[])).status == 403
    assert (await publish(event(), client='unknown-service')).status == 403
    assert (await publish(event(revision=0))).status == 400


async def test_pagination_is_scoped_and_stable(api, publish):
    for revision in range(1, 7):
        await publish(event(revision=revision))
    first = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION, 'limit': 3}))['items']
    second = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION, 'limit': 3, 'before': first[-1]['id']}))['items']
    assert len(first) == len(second) == 3
    assert len({item['id'] for item in first + second}) == 6
    assert [item['entity_revision'] for item in first + second] == [6, 5, 4, 3, 2, 1]
    assert (await api.post(LIST_PATH, {'organization_id': ORGANIZATION, 'before': first[0]['id']}, user='colleague'))['items'] == []


async def test_live_membership_revocation(api, publish, mockserver):
    await publish(event())
    @mockserver.handler('/api/organizations/membership/get')
    def revoked(request):
        return mockserver.make_response(status=403, json={'error': 'forbidden', 'message': 'Нет доступа'})
    await api.post(LIST_PATH, {'organization_id': ORGANIZATION}, expected=403)


async def test_dismiss_survives_replay(api, publish):
    await publish(event())
    item = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'][0]
    await api.post(READ_PATH, {'organization_id': ORGANIZATION, 'ids': [item['id']], 'dismiss': True})
    assert (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'] == []
    assert (await publish(event())).status == 200
    assert (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'] == []


async def test_event_without_assigned_logist_is_still_recorded(api, publish):
    assert (await publish(event(recipient_subject=None))).status == 200
    assert (await publish(event(recipient_subject=None))).status == 200
    assert (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'] == []
    assert (await publish(event())).status == 409


async def test_author_does_not_receive_own_route_change(api, publish, pgsql):
    own_event = event(actor_subject='author')
    assert (await publish(own_event)).status == 200
    assert (await publish(own_event)).status == 200
    assert (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'] == []
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('SELECT count(*) FROM notification_events')
        assert cursor.fetchone()[0] == 1
    # Другой автор по-прежнему уведомляет назначенного логиста.
    assert (await publish(event(revision=3))).status == 200
    items = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items']
    assert len(items) == 1 and items[0]['entity_revision'] == 3


@pytest.mark.parametrize('changes', [
    {'type': 'unknown.event'},
    {'version': 2},
    {'payload': {}},
    {'payload': {key: value for key, value in event(revision=0).items() if key != 'organization_id'}},
    {'payload': {**{key: value for key, value in event().items() if key != 'organization_id'}, 'unexpected': True}},
    {'organization_id': 'not-a-uuid'},
    {'unexpected': True},
])
async def test_event_envelope_rejects_invalid_payload_and_unknown_types(publish, changes, pgsql):
    assert (await publish(event(), envelope_changes=changes)).status == 400
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('SELECT count(*) FROM notification_events')
        assert cursor.fetchone()[0] == 0


async def test_event_identity_cannot_be_reused_with_different_payload(publish):
    assert (await publish(event(), envelope_changes={'id': 'stable-event'})).status == 200
    assert (await publish(event(revision=3), envelope_changes={'id': 'stable-event'})).status == 409


async def test_retry_matches_legacy_uppercase_uuid(publish, pgsql):
    event_key = {'id': 'legacy-event'}
    assert (await publish(event(), envelope_changes=event_key)).status == 200
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute(
            "UPDATE notification_events SET payload = jsonb_set("
            "payload, '{payload,shipment_id}', to_jsonb(%s::text)) WHERE event_id = %s",
            (SHIPMENT.upper(), event_key['id']),
        )

    assert (await publish(event(), envelope_changes=event_key)).status == 200
    assert (await publish(event(shipment_number='different'), envelope_changes=event_key)).status == 409
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('SELECT count(*) FROM notifications')
        assert cursor.fetchone()[0] == 1


async def test_typed_envelope_is_stored_without_duplicate_organization(publish, pgsql):
    assert (await publish(event())).status == 200
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('SELECT event_type, event_version, payload FROM notification_events')
        event_type, version, document = cursor.fetchone()
    assert event_type == 'shipment.route_changed' and version == 1
    assert document['organization_id'] == ORGANIZATION
    assert 'organization_id' not in document['payload']
    assert document['payload']['shipment_id'] == SHIPMENT


async def test_recipient_issuer_is_checked_before_transaction(publish, pgsql):
    response = await publish(event(recipient_issuer='https://other-issuer.invalid'))
    assert response.status == 400
    assert response.json()['error'] == 'invalid_recipient_issuer'
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('SELECT count(*) FROM notification_events')
        assert cursor.fetchone()[0] == 0


async def test_notification_write_failure_rolls_back_event(publish, api, pgsql):
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('ALTER TABLE notifications ADD CONSTRAINT test_reject_write CHECK (false) NOT VALID')
    try:
        assert (await publish(event())).status == 500
        with pgsql['notifications'].cursor() as cursor:
            cursor.execute('SELECT count(*) FROM notification_events')
            assert cursor.fetchone()[0] == 0
    finally:
        with pgsql['notifications'].cursor() as cursor:
            cursor.execute('ALTER TABLE notifications DROP CONSTRAINT test_reject_write')
    # Повтор того же ID после устранения ошибки должен создать уведомление.
    assert (await publish(event())).status == 200
    items = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items']
    assert len(items) == 1

async def test_shipment_created_notifies_logist_and_skips_author(api,publish):
    changes={'type':'shipment.created','id':'shipment-created-1'}
    assert (await publish(event(revision=1),envelope_changes=changes)).status==200
    assert (await publish(event(revision=1),envelope_changes=changes)).status==200
    items=(await api.post(LIST_PATH,{'organization_id':ORGANIZATION}))['items']
    assert len(items)==1 and items[0]['event_type']=='shipment.created'
    own=event(shipment_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',actor_subject='author')
    assert (await publish(own,envelope_changes={'type':'shipment.created','id':'own-created'})).status==200
    assert len((await api.post(LIST_PATH,{'organization_id':ORGANIZATION}))['items'])==1


async def test_inquiry_creation_failure_notifies_requester_once(api, publish):
    envelope = {
        'id': 'failed-inquiry:1',
        'type': 'sales.inquiry.shipment_creation_failed',
        'payload': {'inquiry_id': SHIPMENT, 'inquiry_number': 'ENQ-12',
            'revision': 3, 'recipient_issuer': ISSUER, 'recipient_subject': 'author'},
    }
    for _ in range(2):
        assert (await publish(event(), client='sales-dispatcher', envelope_changes=envelope)).status == 200
    items = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items']
    assert len(items) == 1
    assert items[0]['event_type'] == 'sales.inquiry.shipment_creation_failed'
    assert items[0]['entity_id'] == SHIPMENT
    assert items[0]['entity_number'] == 'ENQ-12'


async def test_rfq_notifications_replay_actor_and_event_types(api, service_client, auth_key):
    token = auth_key.token('service-account-sales-dispatcher', roles=['notifications.publish'], claims={'azp':'sales-dispatcher'})
    body = {'id':'rfq-assigned:1', 'type':'sales.rfq.assigned','version':1,'organization_id':ORGANIZATION,
            'payload':{'rfq_id':SHIPMENT,'rfq_title':'Морской фрахт','revision':1,
                       'recipient_issuer':ISSUER,'recipient_subject':'author','actor_subject':'colleague'}}
    async def send(value):
        return await service_client.post(EVENT_PATH, json=value, headers={'Authorization':'Bearer '+token})
    assert (await send(body)).status == 200
    assert (await send(body)).status == 200
    ready = {**body,'id':'rfq-ready:1','type':'sales.rfq.ready'}
    assert (await send(ready)).status == 200
    items = (await api.post(LIST_PATH, {'organization_id':ORGANIZATION}))['items']
    assert len(items) == 2
    assert await api.post(READ_PATH, {'organization_id': ORGANIZATION, 'ids': [items[0]['id']]}) == {'updated': 1}
    assert {v['event_type'] for v in items} == {'sales.rfq.assigned','sales.rfq.ready'}
    assert all(v['entity_id'] == SHIPMENT for v in items)
    own = {**body,'id':'rfq-own:2','payload':{**body['payload'],'revision':2,'actor_subject':'author'}}
    assert (await send(own)).status == 200
    assert len((await api.post(LIST_PATH, {'organization_id':ORGANIZATION}))['items']) == 2


@pytest.mark.parametrize('failure,expected', [(403, 403), (404, 403), (500, 503), ('invalid_json', 503)])
@pytest.mark.parametrize('operation', ['list', 'read', 'dismiss'])
async def test_inbox_access_failure_does_not_change_notifications(
    api, publish, mockserver, pgsql, failure, expected, operation
):
    await publish(event())
    item = (await api.post(LIST_PATH, {'organization_id': ORGANIZATION}))['items'][0]

    @mockserver.handler('/api/organizations/membership/get')
    def unavailable(request):
        assert request.json == {'organization_id': ORGANIZATION}
        if failure == 'invalid_json':
            return mockserver.make_response(response='invalid organization response', status=200)
        return mockserver.make_response(status=failure, json={'error': 'test', 'message': 'test'})

    body = {'organization_id': ORGANIZATION}
    if operation != 'list':
        body.update({'ids': [item['id']], 'dismiss': operation == 'dismiss'})
    result = await api.post(LIST_PATH if operation == 'list' else READ_PATH, body, expected=expected)
    assert result['error'] == ('organization_access_denied' if expected == 403 else 'dependency_unavailable')
    with pgsql['notifications'].cursor() as cursor:
        cursor.execute('SELECT read_at, dismissed_at FROM notifications WHERE id=%s', (item['id'],))
        assert cursor.fetchone() == (None, None)
