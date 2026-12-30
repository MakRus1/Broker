import pytest
from pytest_userver.client import TestsuiteTaskFailed as TaskFailed
from test_airport_sync import airport, dataset as airport_dataset, due as airport_due, feed
from test_railway_sync import due as railway_due, railway_feed, station
from test_sea_port_sync import dataset as port_dataset, due as port_due, port, port_feed


@pytest.fixture(params=['replaced', 'expired'])
def lose_lease(request, pgsql):
    cursor = pgsql['transport_locations'].cursor()

    def change(source):
        cursor.execute("""
            UPDATE directory_sync
            SET lease = CASE WHEN %s THEN '00000000-0000-0000-0000-000000000001'::uuid ELSE lease END,
                lease_until = CASE WHEN %s THEN now() - INTERVAL '1 second' ELSE lease_until END
            WHERE name = %s AND lease IS NOT NULL AND lease_until > now()
            RETURNING lease::text, lease_until <= now()
        """, (request.param == 'replaced', request.param == 'expired', source))
        row = cursor.fetchone()
        assert row is not None
        lease, expired = row
        assert expired == (request.param == 'expired')
        if not expired:
            assert lease == '00000000-0000-0000-0000-000000000001'
        return lease

    return change


async def test_airport_lost_lease_during_download(service_client, feed, pgsql, mockserver, lose_lease):
    cursor = pgsql['transport_locations'].cursor()
    cursor.execute("SELECT record_count, source_hash FROM directory_sync WHERE name = 'ourairports'")
    previous = cursor.fetchone()
    lease = None

    def download(request):
        nonlocal lease
        lease = lose_lease('ourairports')
        return mockserver.make_response(feed['body'])

    mockserver.handler('/airports.csv')(download)
    await service_client.run_periodic('airport-sync')
    cursor.execute("SELECT record_count, source_hash, lease::text FROM directory_sync WHERE name = 'ourairports'")
    assert lease is not None
    assert cursor.fetchone() == (*previous, lease)
    cursor.execute('SELECT count(*) FROM airport_sources')
    assert cursor.fetchone() == (0,)
    cursor.execute("SELECT count(*) FROM route_locations WHERE kind = 'airport'")
    assert cursor.fetchone() == (0,)


async def test_port_lost_lease_during_download(service_client, port_feed, pgsql, mockserver, lose_lease):
    cursor = pgsql['transport_locations'].cursor()
    cursor.execute("SELECT record_count, source_hash, source_revision FROM directory_sync WHERE name = 'unlocode'")
    previous = cursor.fetchone()
    lease = None

    def releases(request):
        nonlocal lease
        lease = lose_lease('unlocode')
        return port_feed['tags']

    mockserver.json_handler('/unlocode/releases')(releases)
    await service_client.run_periodic('sea-port-sync')
    assert port_feed['calls'] == [('2025-1', 0), ('2025-1', 1), ('2025-1', 2)]
    cursor.execute("SELECT record_count, source_hash, source_revision, lease::text FROM directory_sync WHERE name = 'unlocode'")
    assert lease is not None
    assert cursor.fetchone() == (*previous, lease)
    cursor.execute('SELECT count(*) FROM sea_port_sources')
    assert cursor.fetchone() == (0,)
    cursor.execute("SELECT count(*) FROM route_locations WHERE kind = 'sea_port'")
    assert cursor.fetchone() == (0,)


async def test_railway_lost_lease_during_download(service_client, railway_feed, pgsql, mockserver, lose_lease):
    cursor = pgsql['transport_locations'].cursor()
    cursor.execute("SELECT record_count, source_hash FROM directory_sync WHERE name = 'osm-railway'")
    previous = cursor.fetchone()
    lease = None

    def download(request):
        nonlocal lease
        lease = lose_lease('osm-railway')
        return {'results': {'bindings': railway_feed['rows']}}

    mockserver.json_handler('/railway')(download)
    await service_client.run_periodic('railway-sync')
    cursor.execute("SELECT record_count, source_hash, lease::text FROM directory_sync WHERE name = 'osm-railway'")
    assert lease is not None
    assert cursor.fetchone() == (*previous, lease)
    cursor.execute('SELECT count(*) FROM railway_stations')
    assert cursor.fetchone() == (0,)


async def test_airport_publication_threshold(service_client, feed, pgsql):
    def body(count):
        return airport_dataset(*[
            airport(source=i + 1, name=f'Airport {count} {i}', iata='',
                    icao='AB' + chr(65 + i // 26) + chr(65 + i % 26))
            for i in range(count)
        ])

    cursor = pgsql['transport_locations'].cursor()
    state = "SELECT record_count, source_hash, source_revision FROM directory_sync WHERE name = 'ourairports'"
    feed['body'] = body(100)
    await service_client.run_periodic('airport-sync')
    cursor.execute(state)
    before = cursor.fetchone()
    assert before[0] == 100 and before[2] is None
    cursor.execute("SELECT count(*) FROM route_locations WHERE name LIKE 'Airport 100 %'")
    assert cursor.fetchone() == (100,)
    feed['body'] = body(79)
    airport_due(pgsql)
    with pytest.raises(TaskFailed):
        await service_client.run_periodic('airport-sync')
    cursor.execute(state)
    assert cursor.fetchone() == before
    cursor.execute("SELECT count(*) FROM route_locations WHERE name LIKE 'Airport 100 %'")
    assert cursor.fetchone() == (100,)
    feed['body'] = body(80)
    airport_due(pgsql)
    await service_client.run_periodic('airport-sync')
    cursor.execute(state)
    count, digest, revision = cursor.fetchone()
    assert count == 80 and digest != before[1] and revision is None
    cursor.execute("SELECT count(*) FROM route_locations WHERE name LIKE 'Airport 80 %'")
    assert cursor.fetchone() == (80,)


async def test_port_publication_threshold_and_revision(service_client, port_feed, pgsql):
    def body(count):
        return port_dataset(*[
            port('CNA' + chr(65 + i // 26) + chr(65 + i % 26), name=f'Port {count} {i}')
            for i in range(count)
        ])

    cursor = pgsql['transport_locations'].cursor()
    state = "SELECT record_count, source_hash, source_revision FROM directory_sync WHERE name = 'unlocode'"
    port_feed['parts'][0] = body(100)
    await service_client.run_periodic('sea-port-sync')
    cursor.execute(state)
    before = cursor.fetchone()
    assert before[0] == 100 and before[2] == '2025-1'
    cursor.execute("SELECT count(*) FROM route_locations WHERE name LIKE 'Port 100 %'")
    assert cursor.fetchone() == (100,)
    port_feed['tags'] = [{'name': '2026-1'}]
    port_feed['parts'][0] = body(79)
    port_due(pgsql)
    with pytest.raises(TaskFailed):
        await service_client.run_periodic('sea-port-sync')
    cursor.execute(state)
    assert cursor.fetchone() == before
    cursor.execute("SELECT count(*) FROM route_locations WHERE name LIKE 'Port 100 %'")
    assert cursor.fetchone() == (100,)
    port_feed['parts'][0] = body(80)
    port_due(pgsql)
    await service_client.run_periodic('sea-port-sync')
    cursor.execute(state)
    count, digest, revision = cursor.fetchone()
    assert count == 80 and digest != before[1] and revision == '2026-1'
    cursor.execute("SELECT count(*) FROM route_locations WHERE name LIKE 'Port 80 %'")
    assert cursor.fetchone() == (80,)


async def test_railway_publication_threshold(service_client, railway_feed, pgsql):
    def rows(count):
        return [station(i + 1, name=f'Station {count} {i}') for i in range(count)]

    cursor = pgsql['transport_locations'].cursor()
    state = "SELECT record_count, source_hash, source_revision FROM directory_sync WHERE name = 'osm-railway'"
    railway_feed['rows'] = rows(100)
    await service_client.run_periodic('railway-sync')
    cursor.execute(state)
    before = cursor.fetchone()
    assert before[0] == 100 and before[2] is None
    cursor.execute("SELECT count(*) FROM railway_stations WHERE name LIKE 'Station 100 %'")
    assert cursor.fetchone() == (100,)
    railway_feed['rows'] = rows(79)
    railway_due(pgsql)
    with pytest.raises(TaskFailed):
        await service_client.run_periodic('railway-sync')
    cursor.execute(state)
    assert cursor.fetchone() == before
    cursor.execute("SELECT count(*) FROM railway_stations WHERE name LIKE 'Station 100 %'")
    assert cursor.fetchone() == (100,)
    railway_feed['rows'] = rows(80)
    railway_due(pgsql)
    await service_client.run_periodic('railway-sync')
    cursor.execute(state)
    count, digest, revision = cursor.fetchone()
    assert count == 80 and digest != before[1] and revision is None
    cursor.execute("SELECT count(*) FROM railway_stations WHERE name LIKE 'Station 80 %'")
    assert cursor.fetchone() == (80,)


async def test_finish_write_failure_rolls_back_publications(service_client, feed, port_feed, railway_feed, pgsql):
    cursor = pgsql['transport_locations'].cursor()
    tasks = ('airport-sync', 'sea-port-sync', 'railway-sync')
    for task in tasks:
        await service_client.run_periodic(task)
    state = 'SELECT name, record_count, source_hash, source_revision FROM directory_sync ORDER BY name'
    cursor.execute(state)
    before = cursor.fetchall()
    assert len(before) == 3
    assert before[-1][0] == 'unlocode' and before[-1][3] == '2025-1'
    cursor.execute('SELECT id, name, code FROM route_locations ORDER BY id')
    locations = cursor.fetchall()
    assert len(locations) == 2
    cursor.execute('SELECT id, name FROM railway_stations ORDER BY id')
    stations = cursor.fetchall()
    assert len(stations) == 1
    feed['body'] = airport_dataset(airport(name='Changed airport', iata='NEW'))
    port_feed['tags'] = [{'name': '2026-1'}]
    port_feed['parts'][0] = port_dataset(port(name='Changed port'))
    railway_feed['rows'] = [station(name='Changed station')]
    airport_due(pgsql)
    port_due(pgsql)
    railway_due(pgsql)
    cursor.execute("""
        CREATE SEQUENCE directory_finish_attempts;
        CREATE FUNCTION reject_directory_finish() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            PERFORM nextval('directory_finish_attempts');
            RAISE EXCEPTION 'Ошибка записи метаданных справочника';
        END;
        $$;
        CREATE TRIGGER reject_directory_finish BEFORE UPDATE ON directory_sync
            FOR EACH ROW WHEN (NEW.source_hash IS DISTINCT FROM OLD.source_hash)
            EXECUTE FUNCTION reject_directory_finish();
    """)
    try:
        for attempt, task in enumerate(tasks, start=1):
            with pytest.raises(TaskFailed):
                await service_client.run_periodic(task)
            # nextval переживает откат. Сбой при загрузке или разборе не достиг бы триггера.
            cursor.execute('SELECT last_value, is_called FROM directory_finish_attempts')
            assert cursor.fetchone() == (attempt, True)
        cursor.execute(state)
        assert cursor.fetchall() == before
        cursor.execute('SELECT id, name, code FROM route_locations ORDER BY id')
        assert cursor.fetchall() == locations
        cursor.execute('SELECT id, name FROM railway_stations ORDER BY id')
        assert cursor.fetchall() == stations
        cursor.execute('SELECT iata_code FROM airport_sources')
        assert cursor.fetchall() == [('LHR',)]
        cursor.execute('SELECT locode, name FROM sea_port_sources')
        assert cursor.fetchall() == [('CNSHA', 'Shanghai')]
        cursor.execute('SELECT failure_count, lease FROM directory_sync ORDER BY name')
        assert cursor.fetchall() == [(1, None)] * 3
    finally:
        cursor.execute("""
            DROP TRIGGER reject_directory_finish ON directory_sync;
            DROP FUNCTION reject_directory_finish();
            DROP SEQUENCE directory_finish_attempts;
        """)
