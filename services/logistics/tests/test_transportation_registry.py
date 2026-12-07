"""Курсорный реестр: фильтры, порядок и граница организаций."""
from uuid import UUID
import pytest
from conftest import ORGANIZATION, OTHER_ORGANIZATION, insert_shipment

SHIPMENT = str(UUID(int=1000))

PATH = '/api/v1/transportations/list'


@pytest.fixture
def records(pgsql):
    values = []
    for index in range(24):
        values.append({
            'id': str(UUID(int=index + 1)),
            'container_number': [None, 'MSCU1234567', 'abcd0000001', 'MSCU7654321'][index % 4],
            'type': ['container', 'air', 'rail'][index % 3],
            'container_type_code': ['20DC', '40HC'][index % 2],
            'hazardous': index % 5 == 0,
        })
    with pgsql['logistics'].cursor() as cursor:
        for organization in [ORGANIZATION, OTHER_ORGANIZATION]:
            insert_shipment(cursor, organization, SHIPMENT)
            cursor.executemany("""
                INSERT INTO transportations (organization_id, id, shipment_id,
                    container_number, type, container_type_code, hazardous)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, [(organization, row['id'], SHIPMENT, row['container_number'],
                   row['type'], row['container_type_code'], row['hazardous']) for row in values])
    return values


@pytest.mark.parametrize('sort', ['id', 'container_number', 'container_type', 'type'])
@pytest.mark.parametrize('descending', [False, True])
async def test_cursor_covers_ties_and_empty_values(api, records, sort, descending):
    body = { 'limit': 5, 'sort': sort, 'descending': descending}
    found = []
    for _ in range(10):
        page = await api.post(PATH, body)
        found.extend(row['id'] for row in page['items'])
        if not page.get('next_cursor'):
            break
        body['cursor'] = page['next_cursor']
    field = {'container_type': 'container_type_code'}.get(sort, sort)
    expected = sorted(records, key=lambda row: (
        '' if sort == 'id' else (row[field] or '').lower() if sort == 'container_number' else row[field],
        row['id']), reverse=descending)
    assert found == [row['id'] for row in expected]
    assert len(found) == len(set(found)) == len(records)


async def test_combined_filters_and_case_insensitive_search(api, records):
    page = await api.post(
        PATH,
        {
            'sort': 'container_number',
            'filters': [
                {'field': 'container_number', 'query': '  mscu  '},
                {'field': 'type', 'values': ['container', 'rail']},
                {'field': 'container_type', 'values': ['20DC', '40HC']},
                {'field': 'hazardous', 'values': ['true']},
            ],
        },
    )
    expected = [
        row
        for row in records
        if (row['container_number'] or '').startswith('MSCU')
        and row['type'] in ['container', 'rail']
        and row['hazardous']
    ]
    assert {row['id'] for row in page['items']} == {row['id'] for row in expected}
    assert 'next_cursor' not in page


@pytest.mark.parametrize(
    'patch',
    [
        {'filters': [{'field': 'type', 'values': ['air']}]},
        {'sort': 'type'},
        {'descending': True},
        {'filters': [{'field': 'container_number', 'query': 'MSCU'}]},
        {'filters': [{'field': 'hazardous', 'values': ['false']}]},
    ],
)
async def test_cursor_cannot_be_reused_for_another_query(api, records, patch):
    page = await api.post(PATH, {'limit': 2})
    await api.post(PATH, {'limit': 2, 'cursor': page['next_cursor'], **patch}, expected=400)


async def test_cursor_is_scoped_to_organization(api, records):
    page = await api.post(PATH, {'limit': 2})
    await api.post(PATH, {'limit': 2, 'cursor': page['next_cursor']}, user='other', expected=400)


@pytest.mark.parametrize('query', ['%', '_', "' OR 1=1 --", "\\"])
async def test_search_treats_special_characters_literally(api, records, query):
    assert (
        await api.post(PATH, {'filters': [{'field': 'container_number', 'query': query}]})
    )['items'] == []


async def test_legacy_after_remains_uuid_ordered(api, records):
    page = await api.post(PATH, {'limit': 5})
    more = await api.post(PATH, {'limit': 5, 'after': page['items'][-1]['id']})
    assert [row['id'] for row in more['items']] == [row['id'] for row in records[5:10]]
    await api.post(PATH, {'after': page['items'][-1]['id'], 'sort': 'container_number'}, expected=400)


async def test_exact_page_has_no_false_next_cursor(api, records):
    page = await api.post(PATH, {'limit': len(records)})
    assert len(page['items']) == len(records)
    assert not page.get('next_cursor')


async def test_search_matches_inside_number(api, records):
    page = await api.post(PATH, {'filters': [{'field': 'container_number', 'query': '123'}]})
    assert page['items']
    assert all('123' in row['container_number'] for row in page['items'])


async def test_next_cursor_is_returned_without_opt_in(api, records):
    page = await api.post(PATH, {'limit': 2})
    assert page['next_cursor']['id'] == page['items'][-1]['id']


@pytest.mark.parametrize('field', ['type', 'container_type'])
async def test_empty_filter_set_matches_nothing(api, records, field):
    assert (await api.post(PATH, {'filters': [{'field': field, 'values': []}]}))['items'] == []


async def test_false_hazardous_filter_is_not_omitted(api, records):
    page = await api.post(PATH, {'filters': [{'field': 'hazardous', 'values': ['false']}]})
    assert {row['id'] for row in page['items']} == {
        row['id'] for row in records if not row['hazardous']
    }


@pytest.mark.parametrize('descending', [False, True])
@pytest.mark.parametrize('limit', [1, 3, 10])
async def test_natural_container_numbers_with_empty_and_duplicate_values(api, pgsql, descending, limit):
    numbers = [
        None, '', 'ABCD2', 'abcd2', 'ABCD9', 'ABCD10', 'ABCD100',
        'MSCU0000002', 'MSCU0000010', 'MSCU1234567',
        'X999999999999999999999999999999', 'X1000000000000000000000000000000',
    ]
    rows = [(str(UUID(int=500 + i)), number) for i, number in enumerate(numbers)]
    with pgsql['logistics'].cursor() as cursor:
        insert_shipment(cursor, ORGANIZATION, SHIPMENT)
        cursor.executemany(
            """
            INSERT INTO transportations (organization_id, id, shipment_id, container_number, type)
            VALUES (%s, %s, %s, %s, 'container')
            """,
            [(ORGANIZATION, row_id, SHIPMENT, number)
             for row_id, number in reversed(rows)],
        )
    found = []
    request = {'sort': 'container_number', 'descending': descending, 'limit': limit}
    for _ in range(len(rows) + 1):
        page = await api.post(PATH, request)
        found.extend((item['id'], item.get('container_number')) for item in page['items'])
        if not page.get('next_cursor'):
            break
        request['cursor'] = page['next_cursor']
    assert found == (list(reversed(rows)) if descending else rows)
    assert len({row_id for row_id, _ in found}) == len(rows)
