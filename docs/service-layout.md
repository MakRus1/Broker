# Структура сервиса

Документ отвечает на два вопроса: куда положить новый код и кто владеет
транзакцией. Каталоги создаются по необходимости: если у сервиса одна
таблица и два сценария, `domain/` и `storage/` могут не появиться.

HTTP-контракт сервиса находится только в его `docs/`; C++-клиенты потребителей,
DTO, handlers, SQL, protobuf, регистрация компонентов из `service.yaml` и полный
`static_config.yaml` создаются в каталоге сборки. `make gen` создаёт только заготовки
view и миграции библиотек; остальной код ручной.

## Каталоги

```text
services/<service>/
├── service.yaml                   # Инфраструктура, клиенты, конфиги и библиотеки
├── CMakeLists.txt
├── Makefile                       # Команды из каталога сервиса
├── configs/                       # userver и переменные окружения
├── docs/
│   ├── api/                       # Серверные ручки OpenAPI
│   └── components/schemas/        # Общие HTTP-схемы, ссылки из API
├── proto/                         # gRPC-контракты
├── postgresql/
│   ├── schemas/db_1/              # V0001__migration_name.sql для БД
│   ├── data/                      # Тестовые данные
│   └── queries/                   # Именованные SQL-запросы
├── src/
│   ├── main.cpp                   # Запуск и регистрация компонентов
│   ├── deps.hpp                   # Зависимости сервиса
│   ├── views/<path>/              # HTTP: права, вызов компонента, ответ
│   ├── transport/grpc/            # gRPC-адаптеры
│   ├── components/                # Сценарии, владеют транзакцией
│   ├── domain/                    # Сущности и правила без SQL, HTTP и userver
│   ├── storage/                   # SQL по сущности: Find, Lock, Insert, Save
│   ├── clients/                   # Запросы к соседним сервисам
│   ├── converters/                # DTO ↔ модели
│   ├── models/                    # Структуры
│   └── registry/                  # Описания реестров
└── tests/
    ├── unit/
    ├── benchmarks/
    └── test_*.py                  # Функциональные тесты testsuite
```

Зависимости идут в одну сторону:

```text
views → components → domain, storage, clients
storage → domain, models
domain → models
```

`domain/` не зависит ни от чего, кроме `models/`. `storage/` не вызывает
компоненты и другие сервисы. Код, нужный нескольким сервисам, лежит
в `libs/common`, а не в общем каталоге внутри сервиса.

## Как решить, куда положить код

**`views/` — HTTP.** Проверяет права, переводит DTO в модель, вызывает
компонент и собирает ответ. SQL и бизнес-правил здесь нет. Ошибки описаны
в [handler-errors.md](handler-errors.md).

**`components/` — сценарий: в каком порядке что сделать.** Компонент ходит
в `clients/` до транзакции, открывает транзакцию, берёт данные через
`storage/`, применяет правила из `domain/`, сохраняет через `storage/`
и коммитит. В компоненте нет SQL-строк, разбора `ResultSet` и лестниц `catch`
для сбоев соседей. Если метод длиннее экрана, в нём осталось правило для
`domain/` или запрос для `storage/`. Наследоваться от userver не обязательно.

**`domain/` — что верно для сущности всегда, откуда бы ни пришёл запрос.**
Допустимые переходы статуса, пересчёт сумм счёта, обязательные поля карточки
поставки при выбранных настройках. Код не знает про HTTP, SQL, userver
и `ApiError`; ошибку он выражает своим исключением, а в HTTP-статус её
переводит view или общий маппинг. Признак: функцию можно вызвать
в unit-тесте, просто создав структуру в памяти.

**`storage/` — как сущность лежит в базе.** Одна пара файлов на сущность
(`storage/invoices.hpp`, `storage/shipments.hpp`) со свободными функциями
`Find`, `Lock`, `Insert`, `Save`, а также идемпотентность и события outbox
этой сущности. Внутри только вызовы `sql::k…` и разбор строк в модели:
никаких решений «можно или нельзя» и сетевых вызовов. Для записи
и блокировок первый аргумент — `pg::Transaction&`, для чтения — кластер.
Транзакцию `storage/` не открывает и не коммитит. Классов-репозиториев
нет: класс со своим `cluster_` быстро становится ещё одним компонентом,
и проброс транзакции возвращается. Признак: если заменить SQL-запрос
другим с тем же результатом, меняется только этот файл.

**`clients/` — всё о соседних сервисах поверх сгенерированных клиентов.**
Короткие функции с понятным именем и переводом осмысленных ответов в свои
ошибки: «клиента нет → `invalid_customer`», «нет доступа → 403». Сбой соседа
(5xx, нет ответа, ответ не по контракту) здесь не обрабатывается: это делает
общее правило сгенерированного handler, см.
[handler-errors.md](handler-errors.md#сбой-соседнего-сервиса).
Признак: функция делает сетевой вызов.

**`models/`, `converters/`, `registry/`.** Обычные структуры, преобразования
DTO ↔ модели по сущностям и описания реестров. Реестры читаются через
`platform::registry::ReadPage` из `libs/common`, см.
[registry-lists.md](registry-lists.md).

## Транзакции

Транзакция нужна, когда несколько изменений должны быть атомарны или когда
проверка должна держать блокировку до записи. Одному `SELECT` в Read Committed
она ничего не даёт: запрос и так видит согласованный снимок.

- **Сценарий владеет транзакцией.** Метод компонента сам вызывает `Begin`
  и сам коммитит. Транзакция не выходит за пределы компонента.
- **`pg::Transaction&` принимают только свободные функции `storage/`.**
  У них нет своего `cluster_`, и они не являются компонентами.
- **Компоненту из другого компонента передают данные, а не транзакцию.**
  Если соседу нужно что-то прочитать, он читает это до `Begin` или
  возвращает значение, а решение принимается в сценарии.
- **Чтения без инвариантов идут через `cluster->Execute`** и не открывают
  транзакцию. Снимок (Repeatable Read, только чтение) нужен, только когда два
  и больше запросов должны видеть одно состояние, например наличие записи и её
  история. Для него есть `platform::db::ReadOnly`: лямбда получает транзакцию,
  после неё транзакция фиксируется, а результат лямбды возвращается.

  ```cpp
  const auto entries = platform::db::ReadOnly(cluster_, [&](pg::Transaction& transaction) {
      if (!storage::contracts::Exists(transaction, organization, request.id))
          throw platform::ApiError<404>{"not_found", "Договор не найден"};
      return platform::audit::List(transaction, organization, audit::kContractHistory,
          request.id, request.before, request.limit);
  });
  ```

  Пишущие транзакции открываются явно через `Begin`/`Commit`: в них часто
  несколько точек фиксации и сетевые вызовы между ними.
- **Сетевые вызовы — до `Begin`.** Открытая транзакция не ждёт соседний
  сервис.
- **`FOR UPDATE` — только там, где после проверки идёт запись,** которая
  зависит от прочитанного. Проверка прав и чтения строку не блокируют.

## Пример: изменение поставки

```cpp
models::Shipment ShipmentsComponent::UpdateShipment(...) const {
    const auto rules = storage::settings::LoadRules(cluster_, organization);  // до Begin
    auto transaction = cluster_->Begin(pg::ClusterHostType::kMaster, {});

    auto previous = storage::shipments::Lock(transaction, organization, request.shipment_id);
    domain::CheckRevision(previous, request.expected_revision);

    auto card = domain::UpdateCard(request, previous, Resolve(rules, request.customer_id));
    const auto result = storage::shipments::Save(transaction, organization, card);
    storage::shipments::QueueRouteChanged(transaction, previous, result);

    transaction.Commit();
    return result;
}
```

Метод читается как описание сценария, каждая строка ведёт в один понятный
файл, а `domain::UpdateCard` проверяется unit-тестом без базы.

## Переход со старой раскладки

Раньше в сервисах был каталог `helpers/`, где вперемешку лежали SQL
с транзакцией, чистые правила, перевод ответов соседей и обёртки outbox.
Теперь он разобран во всех сервисах, новый код сразу кладите по слоям выше.
Как раскладывали Shipments:

| Было | Куда |
| --- | --- |
| `idempotency.hpp`, `route_projection.hpp`, `route_notifications.hpp`, `outbox.hpp` | `storage/` |
| `shipment_card.cpp`, `revision.hpp`, `dictionaries.hpp` | `domain/` |
| `organization_admin.hpp` | `clients/organizations.hpp` |
| `json.hpp` | `converters/` |
| `database.hpp` | удалён, псевдоним `pg` и `sql_queries.hpp` подключаются по месту |

Если файл не попадает ни в один слой, это общий код для `libs/common`.
