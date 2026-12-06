# Logistics: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Устройство компонентов —
[docs/architecture/logistics-components.md](../../docs/architecture/logistics-components.md),
термины — [docs/glossary.md](../../docs/glossary.md).

## Владеет данными

Одна база `logistics` (миграции — `postgresql/schemas/db_1`, запросы — `postgresql/queries`):

- поставки (`shipments`), их источники (`shipment_sources`), нумерация, справочные значения;
- участки маршрута поставки (`route_segments`) — только у поставки;
- план контейнеров (`shipment_items`);
- перевозки (`transportations`) и их исполнение по участкам (`route_segment_executions`);
- правила организации (`organization_shipment_rules`), подсказки груза, история (`change_log`),
  `outbox`, результаты идемпотентных команд.

Поставка, позиция, участок и перевозка связаны внешними ключами и меняются в одной
транзакции. Отдельных сервисов Shipments и Transportations больше нет: они слиты в Logistics
(#417–#423). Если документ или комментарий говорит о них как о разных сервисах, это устарело.

## Не владеет

Берёт у соседей по ID через клиентов из `service.yaml`, до открытия транзакции записи:

- `organizations` — сотрудники (проверка логиста);
- `counterparties` — клиенты и участники маршрута;
- `transport_locations` — транспортные пункты и ЖД-станции (пакетное чтение);
- `notifications` — доставка событий через outbox (`platform::notifications::Dispatcher`).

## Кто вызывает

- `web_bff` — почти все ручки `/api/v1/...`: поставки, позиции, перевозки, маршрут, факты, реестры.
- `admin_bff` — настройки поставок `/api/admin/shipments/settings/*`.
- `sales` — `/api/internal/v1/shipments/ensure-created` служебным клиентом с правом
  `shipments.ensure_created`, повтор по ключу источника не создаёт дубль.
- `finance` — чтение поставки и перевозки для начислений.

Изменение OpenAPI в `docs/api` затрагивает этих потребителей: после `make gen` проверь их
вызовы, а для `web_bff` — и типы фронтенда (`pnpm gen` в `frontend/web`).

## Правила изменения

- **Маршрут у поставки, исполнение у перевозки.** Тип, порядок, план, детали моря и авиа
  хранятся в `route_segments`. Исполнитель, факты, детали ЖД, авто и вывоза — в
  `route_segment_executions` по UUID участка. Не дублируй поля участка в перевозке.
- **Участок с исполнением нельзя удалить или сменить ему тип** — это держит внешний ключ,
  ответ 409 `route_segment_in_use`. Перестановка и добавление участков разрешены.
- **Исполнение пишется по одному участку** командой `transportation-routes/save`.
- **Перевозки по плановой позиции** создаёт `shipment-items/create-transportations` в той же
  транзакции, что и новую редакцию позиции. `expected_revision` защищает от гонки реплик
  (`revision_conflict`), `idempotency_key` — от повтора (`idempotency_conflict`).
- **Факт записывается один раз** (`transportation-actuals/record`), повторная запись даёт
  `actual_conflict`; изменение — только через `transportation-actuals/correct`.
- **Сопоставление плана с фактом** — в `src/domain/container_plan.cpp` без доступа к БД.
  Проверки карточки, маршрута и дат — тоже в `src/domain`.
- **События** (изменение маршрута, создание поставки) пишутся в outbox в транзакции
  сценария через `src/storage/outbox.hpp`.
- **Каждое изменение пишет историю** с обязательной редакцией (`libs/audit`).

## Где что лежит

| Задача | Где |
| --- | --- |
| Сценарии и транзакции | `src/components/` — `shipments`, `container_plan`, `transportations`, `transportation_routes`, `settings`, `cargo_suggestions` |
| Правила без БД | `src/domain/` |
| Идемпотентность, outbox | `src/storage/` |
| Колонки и фильтры реестров | `src/registry/`; строки реестров для интерфейса собирает `web_bff` |
| Ручки | `src/views/api/{v1,admin,internal}/...`, путь повторяет URL |
| Права | `permissions.yaml`: `shipments.*`, `transportations.*`; ручке право задаёт `x-permission` в `docs/api` |

## Команды и тесты

```sh
make gen SERVICE=logistics
make test-debug SERVICE=logistics        # или docker-test-debug
make check-gen-all check-format
```

Функциональные тесты — `tests/test_*.py` (testsuite), unit — `tests/unit/`.
Сценарий двух реплик — `tests/integration/logistics_smoke.py` в корне.
Новое правило сопровождай тестом рядом с похожими: маршрут — `test_route_*.py`,
план — `test_container_plan.py`, факты и исполнение — `test_route_segment_executions.py`.

## Ловушки

- **`V0004__create_route_segments.sql` — не образец.** Она удаляет колонки `route_segments` в той же
  миграции, где переносит данные (так сделано при слиянии сервисов). Для новых миграций
  удаление — отдельный поздний этап (скилл `db-migration`).
- **Строки поставки и перевозки читаются составными типами** (`public.shipment_v1`,
  `public.transportation_v1`). Новое поле в карточке — новая версия типа `_v2`, а не `ALTER TYPE`:
  `docs/architecture/postgresql-types.md`.
- **Web BFF ссылается на схемы Logistics через `$ref`** (`services/web_bff/docs/components/schemas/logistics/models.yaml`).
  Новое поле в `Shipment` или `Transportation` доходит до фронта без правок BFF — нужен только `make gen`.

- Документы до слияния (#417) и заметки с именами `shipments`/`transportations` как
  сервисов описывают старое устройство. Сверяйся с кодом.
- Вызов соседнего сервиса внутри открытой транзакции записи держит блокировку строки
  поставки на время сетевого запроса. Сначала читай соседей, потом `Begin`.
- Новое поле участка маршрута решай сразу: это план (у поставки) или исполнение
  (у перевозки). Ошибка в выборе потребует переноса данных миграцией.
