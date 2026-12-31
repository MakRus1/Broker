"""Группы проверяются на одном участке до LIMIT; море/авиа берутся из маршрута поставки."""

import asyncio
from uuid import uuid4
import pytest
from conftest import ORGANIZATION, insert_execution

LIST = "/api/v1/transportations/list"
VALUES = "/api/v1/transportations/filter-values"


@pytest.fixture
async def routes(pgsql, shipments, route_locations):
    station_a, station_b = str(uuid4()), str(uuid4())
    point = lambda identifier, name: {
        "id": identifier,
        "name": name,
        "country_code": "RU",
        "esr_code": "123456",
    }
    port = route_locations.add("sea_port", "Владивосток", "RU", "RUVVO")
    airport = route_locations.add("airport", "Шереметьево", "RU", "SVO")
    sea_id, rail_id, air_id = [str(uuid4()) for _ in range(3)]
    ids = [str(uuid4()) for _ in range(3)]
    structures = [
        [{"id": sea_id, "type": "sea", "sea": {"pol": port}}, {"id": rail_id, "type": "rail"}],
        [
            {"id": rail_id, "type": "international_rail"},
            {"id": air_id, "type": "air", "air": {"destination_airport": airport}},
        ],
        [{"id": rail_id, "type": "rail"}],
    ]
    created = [await shipments.create(structure) for structure in structures]
    # Собственные ЖД-данные перевозок пишутся напрямую: станции в них нарочно общие по ЕСР.
    with pgsql["logistics"].cursor() as cursor:
        for shipment, identifier in zip(created, ids):
            cursor.execute(
                "INSERT INTO transportations (organization_id, id, shipment_id, type) "
                "VALUES (%s, %s, %s, 'rail')",
                (ORGANIZATION, identifier, shipment["id"]),
            )
            insert_execution(cursor, ORGANIZATION, identifier, rail_id, {
                "rail": {
                    "origin_station": point(station_a, "Альфа"),
                    "destination_station": point(station_b, "Бета"),
                },
            })
    return {
        "ids": ids,
        "shipments": created,
        "a": station_a,
        "b": station_b,
        "port": port["id"],
        "airport": airport["id"],
        "sea_id": sea_id,
        "rail_id": rail_id,
    }


async def test_conditions_must_match_same_segment(api, routes):
    # Первый маршрут содержит море и ЖД до Беты; станция не должна приписываться морю.
    result = await api.post(
        LIST,
        {
            "route_filters": [
                {
                    "filters": [
                        {"field": "mode", "values": ["sea"]},
                        {"field": "destination_station", "values": [routes["b"]]},
                    ]
                }
            ]
        },
    )
    assert result["items"] == []
    result = await api.post(
        LIST,
        {
            "route_filters": [
                {
                    "filters": [
                        {"field": "mode", "values": ["rail"]},
                        {"field": "destination_station", "values": [routes["b"]]},
                    ]
                }
            ]
        },
    )
    assert {value["id"] for value in result["items"]} == {
        routes["ids"][0],
        routes["ids"][2],
    }


async def test_multiple_groups_and_main_conditions(api, routes):
    body = {
        "route_filters": [
            {
                "filters": [
                    {"field": "mode", "values": ["sea"]},
                    {"field": "pol", "values": [routes["port"]]},
                ]
            },
            {
                "filters": [
                    {"field": "mode", "values": ["rail"]},
                    {"field": "destination_station", "values": [routes["b"]]},
                ]
            },
        ],
        "limit": 1,
    }
    result = await api.post(LIST, body)
    assert [value["id"] for value in result["items"]] == [routes["ids"][0]]
    assert "next_cursor" not in result
    body["filters"] = [{"field": "id", "values": [routes["ids"][1]]}]
    assert (await api.post(LIST, body))["items"] == []


async def test_airport_and_port_come_from_shipment_route(api, shipments, routes):
    result = await api.post(
        LIST,
        {
            "route_filters": [
                {
                    "filters": [
                        {"field": "destination_airport", "values": [routes["airport"]]}
                    ]
                }
            ]
        },
    )
    assert [value["id"] for value in result["items"]] == [routes["ids"][1]]
    # Удалённый порт исчезает из поиска вместе с новой редакцией маршрута поставки;
    # ЖД-участок с данными перевозки остаётся: правка затрагивает только порт.
    await shipments.set_route(
        routes["shipments"][0]["id"],
        [{"id": routes["sea_id"], "type": "sea"}, {"id": routes["rail_id"], "type": "rail"}],
    )
    assert (
        await api.post(
            LIST,
            {
                "route_filters": [
                    {"filters": [{"field": "pol", "values": [routes["port"]]}]}
                ]
            },
        )
    )["items"] == []


async def test_values_respect_other_conditions_and_page(api, routes):
    registry = {
        "route_filters": [
            {
                "filters": [
                    {"field": "mode", "values": ["sea"]},
                    {"field": "pol", "values": [routes["port"]]},
                ]
            }
        ]
    }
    result = await api.post(
        VALUES,
        {
            "scope": "route",
            "registry": registry,
            "field": "mode",
            "group": 0,
            "limit": 1,
        },
    )
    assert result["values"] == [{"value": "sea", "label": "sea"}]
    result = await api.post(
        VALUES,
        {
            "scope": "route",
            "registry": {},
            "field": "destination_station",
            "query": "Бета",
        },
    )
    assert result["values"] == [{"value": routes["b"], "label": "Бета · 123456"}]
    assert (
        await api.post(
            VALUES,
            {"scope": "route", "registry": {}, "field": "destination_station"},
            user="other",
        )
    )["values"] == []


async def test_route_cursor_scope_and_organization(api, routes):
    first = await api.post(
        LIST,
        {
            "limit": 1,
            "route_filters": [
                {"filters": [{"field": "destination_station", "values": [routes["b"]]}]}
            ],
        },
    )
    assert first.get("next_cursor")
    await api.post(
        LIST,
        {
            "cursor": first["next_cursor"],
            "route_filters": [{"filters": [{"field": "mode", "values": ["sea"]}]}],
        },
        expected=400,
    )
    result = await api.post(
        LIST,
        {"route_filters": [{"filters": [{"field": "mode", "values": ["rail"]}]}]},
        user="other",
    )
    assert result["items"] == []


@pytest.mark.parametrize(
    "filters",
    [
        [{"field": "mode; SELECT 1", "values": ["sea"]}],
        [{"field": "pol", "values": ["not-uuid"]}],
        [{"field": "mode", "values": ["sea"], "query": "sea"}],
    ],
)
async def test_invalid_group_conditions(api, filters):
    await api.post(LIST, {"route_filters": [{"filters": filters}]}, expected=400)


async def test_route_values_cursor_covers_distinct_modes(api, routes):
    first = await api.post(
        VALUES, {"scope": "route", "registry": {}, "field": "mode", "limit": 2}
    )
    second = await api.post(
        VALUES,
        {
            "scope": "route",
            "registry": {},
            "field": "mode",
            "limit": 2,
            "after": first["next_after"],
        },
    )
    assert [value["value"] for value in first["values"] + second["values"]] == [
        "air",
        "international_rail",
        "rail",
        "sea",
    ]
    assert "next_after" not in second


@pytest.mark.parametrize(
    "field,key,label",
    [
        ("pol", "port", "Владивосток · RUVVO"),
        ("pod", None, None),
        ("origin_airport", None, None),
        ("destination_airport", "airport", "Шереметьево · SVO"),
    ],
)
async def test_location_values_catalogue(api, routes, field, key, label):
    result = await api.post(VALUES, {"scope": "route", "registry": {}, "field": field})
    expected = [] if key is None else [{"value": routes[key], "label": label}]
    assert result["values"] == expected


async def test_shared_endpoint_distinguishes_catalogues(api):
    root = await api.post(VALUES, {"registry": {}})
    route = await api.post(VALUES, {"registry": {}, "scope": "route"})
    assert all("label" not in field for field in root["fields"] + route["fields"])
    assert "container_number" in {field["id"] for field in root["fields"]}
    assert "mode" not in {field["id"] for field in root["fields"]}
    assert "mode" in {field["id"] for field in route["fields"]}
    assert "container_number" not in {field["id"] for field in route["fields"]}
    await api.post(VALUES, {"registry": {}, "scope": "unknown"}, expected=400)
    await api.post(
        VALUES,
        {"registry": {}, "scope": "route", "field": "mode", "group": 1},
        expected=400,
    )
    await api.post(
        VALUES,
        {"registry": {}, "scope": "route", "field": "mode", "candidates": ["sea"]},
        expected=400,
    )


async def test_station_candidates_keep_empty_value_alternative(api, routes):
    async def ids(values):
        result = await api.post(LIST, {'route_filters': [{'filters': [
            {'field': 'destination_station', 'values': values},
        ]}]})
        return {item['id'] for item in result['items']}

    empty = await ids([''])
    selected = await ids([routes['b']])
    assert await ids(['', routes['b']]) == empty | selected


@pytest.mark.parametrize("field", ["origin_station", "destination_station"])
async def test_station_values_by_id_before_limit(api, pgsql, routes, field):
    # Один ЕСР у двух станций, у первой две подписи на разных перевозках.
    a, b = sorted([routes["a"], routes["b"]])
    with pgsql["logistics"].cursor() as cursor:
        for tid, sid, name in zip(routes["ids"], [a, b, a], ["Zulu", "Beta", "Alpha"]):
            cursor.execute(
                "UPDATE route_segment_executions SET data = jsonb_build_object("
                "'rail', jsonb_build_object(%s::text, jsonb_build_object("
                "'id', %s::text, 'name', %s::text, 'country_code', 'RU', 'esr_code', '123456'))) "
                "WHERE organization_id = %s AND transportation_id = %s AND segment_id = %s",
                (field, sid, name, ORGANIZATION, tid, routes["rail_id"]),
            )
            assert cursor.rowcount == 1
    body = {"scope": "route", "field": field, "registry": {}, "limit": 1}
    first = await api.post(VALUES, body)
    assert first["values"] == [{"value": a, "label": "Alpha · 123456"}]
    assert first["next_after"] == a
    last = await api.post(VALUES, {**body, "after": a})
    assert last["values"] == [{"value": b, "label": "Beta · 123456"}]
    assert "next_after" not in last
    assert (await api.post(VALUES, {**body, "after": b}))["values"] == []
    assert (await api.post(VALUES, body, user="other"))["values"] == []

    # Ограничения накладываются до выбора минимальной подписи.
    zulu = [{"value": a, "label": "Zulu · 123456"}]
    main = {"filters": [{"field": "id", "values": [routes["ids"][0]]}]}
    assert (await api.post(VALUES, {**body, "registry": main}))["values"] == zulu
    assert (await api.post(VALUES, {**body, "query": "Zulu"}))["values"] == zulu
    # На одном ID должны сохраниться все варианты подписи до отбора по тексту.
    assert (await api.post(VALUES, {**body, "query": "  zULu "}))["values"] == zulu
    by_code = {**body, "query": "123456"}
    assert (await api.post(VALUES, by_code)) == first
    assert (await api.post(VALUES, {**by_code, "after": a})) == last
    assert (await api.post(VALUES, {**by_code, "after": b}))["values"] == []
    assert (await api.post(VALUES, by_code, user="other"))["values"] == []
    for invalid in ["", "not-a-uuid"]:
        await api.post(VALUES, {**by_code, "after": invalid}, expected=400)
    own = {"field": field, "values": [b]}
    sea = {"field": "mode", "values": ["sea"]}
    groups = [{"filters": [sea]}, {"filters": [own]}]
    both = {**body, "registry": {"route_filters": groups}, "group": 1}
    assert (await api.post(VALUES, both))["values"] == zulu
    # Условие соседней группы сохраняется и при непустом поиске.
    assert (await api.post(VALUES, {**both, "query": "Alpha"}))["values"] == []
    assert (await api.post(VALUES, {**both, "query": "Zulu"}))["values"] == zulu
    # В соседней группе тот же фильтр не исключается.
    groups[0]["filters"] = [own]
    assert (await api.post(VALUES, both))["values"] == last["values"]
    groups[1]["filters"] = [own, sea]
    assert (await api.post(VALUES, both))["values"] == []


async def test_station_search_literal_characters(api, pgsql, routes):
    # Все три исполнения имеют один ID станции, но разные варианты её названия.
    names = ["Яркая%А", "Яркая_Б", "Яркая\\В"]
    with pgsql["logistics"].cursor() as cursor:
        for tid, name in zip(routes["ids"], names):
            cursor.execute(
                "UPDATE route_segment_executions SET data = jsonb_set("
                "data, '{rail,destination_station,name}', to_jsonb(%s::text)) "
                "WHERE organization_id = %s AND transportation_id = %s AND segment_id = %s",
                (name, ORGANIZATION, tid, routes["rail_id"]),
            )
            assert cursor.rowcount == 1

    body = {"scope": "route", "field": "destination_station", "registry": {}}
    for query, name in zip(["%", "_", "\\"], names):
        result = await api.post(VALUES, {**body, "query": query})
        assert result["values"] == [{"value": routes["b"], "label": name + " · 123456"}]
    assert (await api.post(VALUES, {**body, "query": "яРкАя_б"}))["values"] == [
        {"value": routes["b"], "label": "Яркая_Б · 123456"}
    ]
    assert (await api.post(VALUES, {**body, "query": "Нет станции"}))["values"] == []


async def test_four_station_readers_execute_one_query(
    api, pgsql, routes, service_client, testpoint,
):
    body = {"scope": "route", "field": "destination_station", "registry": {}}
    joined = asyncio.Event()
    count = 0

    @testpoint("station-page-reader")
    def reader(_data):
        nonlocal count
        count += 1
        if count == 4:
            joined.set()

    await service_client.update_server_state()
    async with service_client.capture_logs() as logs:
        with pgsql["logistics"].cursor() as cursor:
            # Удерживаем первое чтение до присоединения всех четырёх обработчиков.
            cursor.execute("BEGIN")
            pending = []
            try:
                cursor.execute("LOCK TABLE route_segment_executions IN ACCESS EXCLUSIVE MODE")
                pending = [asyncio.create_task(api.post(VALUES, body)) for _ in range(4)]
                await asyncio.wait_for(joined.wait(), timeout=3)
            finally:
                cursor.execute("ROLLBACK")
                pages = await asyncio.gather(*pending)
    assert all(p["values"] == [{"value": routes["b"], "label": "Бета · 123456"}] for p in pages)
    # Один SQL создаёт несколько записей журнала. Считаем только завершённые вызовы.
    queries = logs.select(stopwatch_name="pg_query", **{"db.statement_name": "registry_filter_values"})
    assert len(queries) == 1


async def test_concurrent_station_values_validate_each_request(api, routes):
    body = {"scope": "route", "field": "destination_station", "registry": {}}
    expected = [{"value": routes["b"], "label": "Бета · 123456"}]
    results = await asyncio.gather(
        api.post(VALUES, body),
        api.post(VALUES, {**body, "query": " "}),
        api.post(VALUES, body, roles=[], expected=403),
        api.post(VALUES, {**body, "after": "broken"}, expected=400),
        api.post(VALUES, {**body, "query": "Альфа"}),
        api.post(VALUES, {**body, "field": "origin_station"}),
        api.post(VALUES, {**body, "registry": {
            "filters": [{"field": "customer_id", "values": [str(uuid4())]}],
        }}),
    )
    assert results[0]["values"] == results[1]["values"] == expected
    assert results[4]["values"] == results[6]["values"] == []
    assert results[5]["values"] == [{"value": routes["a"], "label": "Альфа · 123456"}]


async def test_station_values_with_empty_search_and_customer(api, routes):
    body = {"scope": "route", "field": "destination_station", "registry": {}}
    expected = [{"value": routes["b"], "label": "Бета · 123456"}]
    assert (await api.post(VALUES, body))["values"] == expected
    assert (await api.post(VALUES, {**body, "query": ""}))["values"] == expected

    # Для фильтра по клиенту нужна поставка. Проверяем переход к общему запросу и обратно.
    customer = routes["shipments"][0]["customer_id"]
    for value, items in [(customer, expected), (str(uuid4()), [])]:
        registry = {"filters": [{"field": "customer_id", "values": [value]}]}
        assert (await api.post(VALUES, {**body, "registry": registry}))["values"] == items
    assert (await api.post(VALUES, body))["values"] == expected


async def test_customer_filter_follows_shipment_customer(api, routes):
    shipment = routes["shipments"][0]
    previous, current = shipment["customer_id"], str(uuid4())
    await api.post("/api/v1/shipments/update", {
        "shipment_id": shipment["id"], "expected_revision": shipment["revision"],
        "customer_id": current,
    })
    filters = [{"field": "customer_id", "values": [current]}]
    result = await api.post(LIST, {"filters": filters, "limit": 1})
    assert [item["id"] for item in result["items"]] == [routes["ids"][0]]
    stale = await api.post(LIST, {"filters": [{"field": "customer_id", "values": [previous]}]})
    assert stale["items"] == []
    facets = await api.post(VALUES, {"registry": {}, "field": "customer_id"})
    assert {"value": current, "label": current} in facets["values"]
    assert previous not in {value["value"] for value in facets["values"]}
    result = await api.post(
        LIST, {"filters": filters, "route_filters": [{"filters": [{"field": "mode", "values": ["sea"]}]}]}
    )
    assert [item["id"] for item in result["items"]] == [routes["ids"][0]]


async def test_station_execution_and_missing_segment(api, pgsql, routes):
    # У второй перевозки той же поставки ещё нет исполнения ЖД-участка.
    missing = str(uuid4())
    with pgsql["logistics"].cursor() as cursor:
        cursor.execute(
            "INSERT INTO transportations (organization_id, id, shipment_id, type) "
            "VALUES (%s, %s, %s, 'rail')",
            (ORGANIZATION, missing, routes["shipments"][0]["id"]),
        )

    async def ids(stations, user="author"):
        result = await api.post(
            LIST,
            {"route_filters": [{"filters": [
                {"field": "mode", "values": ["rail"]},
                {"field": "destination_station", "values": stations},
            ]}]},
            user=user,
        )
        return sorted(item["id"] for item in result["items"])

    selected = [routes["ids"][0], routes["ids"][2]]
    assert await ids([routes["b"]]) == sorted(selected)
    assert await ids([""]) == [missing]
    assert await ids(["", routes["b"]]) == sorted(selected + [missing])
    assert await ids([routes["b"]], "other") == []


@pytest.mark.parametrize("descending", [False, True])
async def test_station_pages_keep_full_route(api, routes, descending):
    body = {
        "sort": "container_number",
        "descending": descending,
        "limit": 1,
        "route_filters": [{"filters": [
            {"field": "origin_station", "values": [routes["a"]]},
            {"field": "destination_station", "values": [routes["b"]]},
        ]}],
    }
    # Номера контейнеров одинаково пусты. При равенстве номеров порядок задаёт ID.
    lengths = dict(zip(routes["ids"], [2, 2, 1]))
    for index, expected in enumerate(sorted(routes["ids"], reverse=descending)):
        page = await api.post(LIST, body)
        assert [item["id"] for item in page["items"]] == [expected]
        assert len(page["items"][0]["route_segments"]) == lengths[expected]
        if index < 2:
            body["cursor"] = page["next_cursor"]
        else:
            assert "next_cursor" not in page


async def test_two_station_conditions_on_one_execution(api, pgsql, shipments):
    first, second, tid, a, b = [str(uuid4()) for _ in range(5)]
    shipment = await shipments.create([
        {"id": first, "type": "rail"}, {"id": second, "type": "international_rail"},
    ])

    def station(identifier):
        return {"id": identifier, "name": "Узел", "country_code": "RU", "esr_code": "123456"}

    with pgsql["logistics"].cursor() as cursor:
        cursor.execute(
            "INSERT INTO transportations (organization_id, id, shipment_id, type) "
            "VALUES (%s, %s, %s, 'rail')",
            (ORGANIZATION, tid, shipment["id"]),
        )
        for segment, identifier in [(first, a), (second, b)]:
            insert_execution(cursor, ORGANIZATION, tid, segment, {
                "rail": {"origin_station": station(identifier), "destination_station": station(identifier)},
            })

    filters = [{"field": "origin_station", "values": [a, b]}]
    body = {"route_filters": [{"filters": filters}]}
    assert [row["id"] for row in (await api.post(LIST, body))["items"]] == [tid]
    filters[0]["values"] = [a]
    filters.append({"field": "destination_station", "values": [b]})
    assert (await api.post(LIST, body))["items"] == []


async def test_mode_label_with_and_without_station(api, routes):
    async def ids(query, *extra):
        filters = [{"field": "mode", "query": query}, *extra]
        result = await api.post(LIST, {"route_filters": [{"filters": filters}]})
        return [item["id"] for item in result["items"]]

    # Морской участок есть в плане, но станция относится только к ЖД-исполнению.
    assert await ids("sea") == [routes["ids"][0]]
    assert await ids("sea", {"field": "destination_station", "values": [routes["b"]]}) == []
    assert await ids("INTERNATIONAL") == [routes["ids"][1]]
    assert await ids("INTERNATIONAL", {"field": "origin_station", "values": [routes["a"]]}) == [
        routes["ids"][1]
    ]


@pytest.mark.parametrize("field", ["origin_station", "destination_station"])
async def test_station_page_tracks_edits_and_skips_duplicate_ids(api, pgsql, routes, field):
    a, b, c = sorted(str(uuid4()) for _ in range(3))
    body = {"scope": "route", "field": field, "registry": {}, "limit": 2}

    def assign(tid, station, name):
        with pgsql["logistics"].cursor() as cursor:
            cursor.execute(
                "UPDATE route_segment_executions SET data = jsonb_set(data, "
                "ARRAY['rail', %s::text], jsonb_build_object('id', %s::text, "
                "'name', %s::text, 'country_code', 'RU', 'esr_code', '123456')) "
                "WHERE organization_id = %s AND transportation_id = %s AND segment_id = %s",
                (field, station, name, ORGANIZATION, tid, routes["rail_id"]),
            )
            assert cursor.rowcount == 1

    def value(station, name):
        return {"value": station, "label": f"{name} · 123456"}

    x, y, z = routes["ids"]
    assign(x, c, "Charlie")
    assign(y, a, "Alpha")
    assign(z, b, "Bravo")
    first = await api.post(VALUES, body)
    assert first["values"] == [value(a, "Alpha"), value(b, "Bravo")]
    assert first["next_after"] == b
    last = await api.post(VALUES, {**body, "after": first["next_after"]})
    assert last["values"] == [value(c, "Charlie")]
    assert "next_after" not in last

    # После переноса последнего исполнения C в B меняются и подпись, и конец списка.
    assign(x, b, "Able")
    updated = await api.post(VALUES, body)
    assert updated["values"] == [value(a, "Alpha"), value(b, "Able")]
    assert "next_after" not in updated
    assert (await api.post(VALUES, {**body, "after": b}))["values"] == []
    assign(x, b, "Zulu")
    assert (await api.post(VALUES, body))["values"] == first["values"]


@pytest.mark.parametrize("field", ["origin_station", "destination_station"])
@pytest.mark.parametrize(
    ("name", "code", "label"),
    [
        ("Узел", "012345", "Узел · 012345"),
        ("Узел", None, "Узел"),
        (None, "012345", "012345"),
        (None, None, ""),
        ("", "012345", " · 012345"),
        ("Узел", "", "Узел · "),
    ],
)
async def test_station_label_parts(api, pgsql, routes, field, name, code, label):
    station = str(uuid4())
    # У всех трёх исполнений один UUID. Отсутствующий ключ не равен пустой строке.
    with pgsql["logistics"].cursor() as cursor:
        cursor.execute(
            "UPDATE route_segment_executions SET data = jsonb_set(data, "
            "ARRAY['rail', %s::text], jsonb_strip_nulls(jsonb_build_object("
            "'id', %s::text, 'name', %s::text, 'esr_code', %s::text))) "
            "WHERE organization_id = %s AND segment_id = %s",
            (field, station, name, code, ORGANIZATION, routes["rail_id"]),
        )
        assert cursor.rowcount == 3

    result = await api.post(VALUES, {"scope": "route", "field": field, "registry": {}})
    assert result["values"] == [{"value": station, "label": label}]
    assert "next_after" not in result


async def test_station_reads_isolate_organizations_and_refresh(api, pgsql, routes, service_client, testpoint):
    body = {"scope": "route", "field": "destination_station", "registry": {}}
    joined = asyncio.Event()
    count = 0

    @testpoint("station-page-reader")
    def reader(_data):
        nonlocal count
        count += 1
        if count == 2:
            joined.set()

    await service_client.update_server_state()
    async with service_client.capture_logs() as logs:
        with pgsql["logistics"].cursor() as cursor:
            cursor.execute("BEGIN")
            pending = []
            try:
                cursor.execute("LOCK TABLE route_segment_executions IN ACCESS EXCLUSIVE MODE")
                pending = [asyncio.create_task(api.post(VALUES, body, user=u)) for u in ("author", "other")]
                await asyncio.wait_for(joined.wait(), timeout=3)
            finally:
                cursor.execute("ROLLBACK")
                pages = await asyncio.gather(*pending)
    assert pages[0]["values"] == [{"value": routes["b"], "label": "Бета · 123456"}]
    assert pages[1]["values"] == []
    assert len(logs.select(stopwatch_name="pg_query", **{"db.statement_name": "registry_filter_values"})) == 2
    with pgsql["logistics"].cursor() as cursor:
        cursor.execute(
            "UPDATE route_segment_executions SET data = jsonb_set(data, "
            "'{rail,destination_station,name}', to_jsonb('Гамма'::text)) "
            "WHERE organization_id = %s AND segment_id = %s",
            (ORGANIZATION, routes["rail_id"]),
        )
        assert cursor.rowcount == 3
    assert (await api.post(VALUES, body))["values"] == [{"value": routes["b"], "label": "Гамма · 123456"}]
