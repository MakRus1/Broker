"""История показывает изменённые поля и изолирована так же, как карточка контрагента."""

import json
from uuid import uuid4

import pytest

from conftest import ORGANIZATION


def changes(event):
    """Изменения события: поле → (до, после); «до» None — состояние до не известно."""
    return {
        change['field']: (change.get('before'), change.get('after'))
        for change in event['changes']
    }


async def create_card(api, name='Клиент'):
    response = await api.post(
        '/api/v1/counterparties/create', {'id': str(uuid4()), 'name': name}, expected=201
    )
    return response['counterparty']


async def test_history_records_actor_and_snapshots(api):
    created = await create_card(api)
    updated_response = await api.post(
        '/api/v1/counterparties/update',
        {
            'id': created['id'],
            'expected_revision': 1,
            'name': 'Новое имя',
            'legal_name': 'ООО Новое имя',
            'roles': ['customer'],
            'contacts': [{'name': 'Анна', 'email': 'anna@example.test'}],
        },
    )
    updated = updated_response['counterparty']
    archived_response = await api.post(
        '/api/v1/counterparties/set-archived',
        {
            'id': created['id'],
            'expected_revision': 2,
            'archived': True,
        },
    )
    archived = archived_response['counterparty']
    restored_response = await api.post(
        '/api/v1/counterparties/set-archived',
        {
            'id': created['id'],
            'expected_revision': 3,
            'archived': False,
        },
    )
    restored = restored_response['counterparty']

    response = await api.post(
        '/api/v1/counterparties/history', {'id': created['id']}, roles=['counterparties.read']
    )
    events = response['items']
    assert [event['action'] for event in events] == [
        'restore_counterparty',
        'archive_counterparty',
        'update_counterparty',
        'create_counterparty',
    ]
    assert [event['revision'] for event in events] == [4, 3, 2, 1]
    assert [event['id'] for event in events] == sorted(
        [event['id'] for event in events], reverse=True
    )
    for event in events:
        assert event['actor'].endswith('#author')
        assert event['actor_name'] == 'author'
        assert event['occurred_at'].endswith('+00:00')
    assert changes(events[0]) == {'archived': (['true'], ['false'])}
    assert changes(events[1]) == {'archived': (['false'], ['true'])}
    assert changes(events[2]) == {
        'name': (['Клиент'], ['Новое имя']),
        'legal_name': ([], ['ООО Новое имя']),
        'roles': ([], ['customer']),
        'contacts': ([], ['Анна · anna@example.test']),
    }
    # Создание: только заполненные поля, состояния «до» нет.
    assert changes(events[3]) == {'name': (None, ['Клиент'])}
    kinds = {change['field']: change['kind'] for change in events[2]['changes']}
    assert kinds == {'name': 'text', 'legal_name': 'text', 'roles': 'set', 'contacts': 'list'}
    assert archived['archived'] is True and restored['archived'] is False
    assert updated['revision'] == 2


async def test_history_cursor_keeps_previous_snapshot_outside_page(api):
    created = await create_card(api)
    await api.post(
        '/api/v1/counterparties/update',
        {
            'id': created['id'],
            'expected_revision': 1,
            'name': 'Обновлённый клиент',
        },
    )
    first = (await api.post('/api/v1/counterparties/history', {'id': created['id'], 'limit': 1}))[
        'items'
    ]
    assert len(first) == 1
    # Снимок «до» берётся из записи за пределами страницы.
    assert changes(first[0]) == {'name': (['Клиент'], ['Обновлённый клиент'])}
    second = (
        await api.post(
            '/api/v1/counterparties/history',
            {
                'id': created['id'],
                'limit': 1,
                'before': first[0]['id'],
            },
        )
    )['items']
    assert len(second) == 1
    assert second[0]['action'] == 'create_counterparty'
    assert second[0]['id'] < first[0]['id']
    assert (
        await api.post(
            '/api/v1/counterparties/history',
            {
                'id': created['id'],
                'before': second[0]['id'],
            },
        )
    )['items'] == []


async def test_history_does_not_leak_other_organizations_or_entities(api):
    card = await create_card(api)
    other_card = await create_card(api, name='Другой контрагент')
    response = await api.post('/api/v1/counterparties/history', {'id': card['id']})
    assert [changes(event) for event in response['items']] == [{'name': (None, ['Клиент'])}]
    await api.post('/api/v1/counterparties/history', {'id': card['id']}, user='other', expected=404)
    await api.post(
        '/api/v1/counterparties/history',
        {'id': other_card['id']},
        roles=['counterparties.write'],
        expected=403,
    )
    await api.post('/api/v1/counterparties/history', {'id': str(uuid4())}, expected=404)


@pytest.mark.parametrize(
    'patch',
    [{'limit': 0}, {'limit': 101}, {'before': 0}, {'id': 'bad-id'}, {'actor_name': 'spoofed'}],
)
async def test_history_rejects_invalid_parameters(api, patch):
    await api.post('/api/v1/counterparties/history', {'id': str(uuid4()), **patch}, expected=400)


async def test_failed_update_and_replayed_create_do_not_add_history(api):
    created = await create_card(api)
    await api.post(
        '/api/v1/counterparties/create',
        {'id': created['id'], 'name': created['name']},
        expected=201,
    )
    await api.post(
        '/api/v1/counterparties/update',
        {
            'id': created['id'],
            'name': 'Не должно сохраниться',
            'expected_revision': 2,
        },
        expected=409,
    )
    events = (await api.post('/api/v1/counterparties/history', {'id': created['id']}))['items']
    assert len(events) == 1
    assert changes(events[0]) == {'name': (None, [created['name']])}


async def test_legacy_history_preserves_unknown_fields_and_infers_adjacent_snapshot(api, pgsql):
    created = await create_card(api)
    # Имитируем перенесённые записи: исходный снимок только с названием, без редакции в снимке,
    # и редакции с пропуском.
    with pgsql['counterparties'].cursor() as cursor:
        cursor.execute(
            "UPDATE change_log SET snapshot=%s::jsonb, revision=1, actor_name='' "
            "WHERE entity_id=%s",
            (json.dumps({'id': created['id'], 'name': 'Старое имя'}), created['id']),
        )
        for revision in (2, 3, 5):
            snapshot = json.dumps({**created, 'revision': revision, 'name': f'Редакция {revision}'})
            cursor.execute(
                """INSERT INTO change_log (organization_id, entity, entity_id, revision, action,
                    actor, actor_name, request, snapshot)
                VALUES (%s, 'counterparty', %s, %s, 'update_counterparty', 'legacy#user', '',
                    %s::jsonb, %s::jsonb)""",
                (ORGANIZATION, created['id'], revision, snapshot, snapshot),
            )
    events = (await api.post('/api/v1/counterparties/history', {'id': created['id']}))['items']
    # Между редакциями 3 и 5 есть пропуск: состояние «до» не известно.
    assert changes(events[0])['name'] == (None, ['Редакция 5'])
    assert changes(events[1]) == {'name': (['Редакция 2'], ['Редакция 3'])}
    assert 'actor_name' not in events[1]
    # В исходном снимке нет редакции: «до» следующей записи не известно.
    assert changes(events[2])['name'] == (None, ['Редакция 2'])
    assert changes(events[3]) == {'name': (None, ['Старое имя'])}
    assert events[3]['revision'] == 1
    # Даже при лимите 1 предыдущий снимок берётся из более раннего события.
    page = (
        await api.post(
            '/api/v1/counterparties/history',
            {
                'id': created['id'],
                'before': events[0]['id'],
                'limit': 1,
            },
        )
    )['items']
    assert page[0]['changes'] == events[1]['changes']
