# Transport Locations: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Устройство —
[docs/architecture/transport-locations.md](../../docs/architecture/transport-locations.md),
синхронизации и их настройки — [README.md](README.md).

## Владеет данными

База `transport_locations`: общие для всех организаций справочники морских портов, аэропортов
и ЖД-станций, расписание и аренда синхронизаций.

## Не владеет

Маршрутами, датами и бизнес-правилами — это Logistics. Источники: OurAirports, UN/LOCODE, OSM.
Настройки синхронизаций — динамические конфиги (`schemas/configs/transport_locations/`).

## Кто вызывает

`logistics` и `sales` — пакетное чтение активных пунктов по UUID и станций по ЕСР;
`web_bff` — поиск; `admin_bff` — администрирование.

## Правила изменения

- Загрузка и разбор внешнего источника — до транзакции публикации; публикация проверяет аренду
  `DirectorySyncComponent` в своей транзакции, чтобы две реплики не запускали одну синхронизацию.
- Архивирование не удаляет запись: сохранённые маршруты продолжают её показывать.
- Поиск и пакетное чтение требуют `shipments.read` или `transportations.read`; администрирование —
  платформенный администратор.

## Где что лежит

`src/components/` — `locations`, `railway_stations`, `airport_sync`, `sea_port_sync`, `railway_sync`,
`directory_sync`; CSV — `src/converters/csv.hpp`; реестры — `src/registry/`.

## Тесты

`make test-debug SERVICE=transport_locations`; синхронизации — `tests/test_*_sync.py`.
