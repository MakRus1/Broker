# Журнал изменений (`libs/audit`)

Кто, что и с каким результатом изменил, записывается в одну таблицу
`change_log` в БД сервиса. Запись идёт в той же транзакции, что и само
изменение.

## Подключение

```yaml
libraries: [common, audit]
audit:
  transportation:                  # вид сущности в change_log.entity
    model: Transportation          # модель OpenAPI, которая кладётся в snapshot
    actions: [create_transportation, set_route]
    history: [set_route]           # необязательно: что показывать в истории, по умолчанию все actions
```

`make gen` добавляет:

- зависимость `broker_audit` в CMake;
- очередную миграцию `Vxxxx__create_change_log.sql` со стандартной таблицей
  из `libs/audit/postgresql/schema.sql`;
- заголовок `audit/actions.hpp` с константами действий:

```cpp
namespace transportations::audit {
inline constexpr platform::audit::Action<models::Transportation> kSetRoute{
    "transportation", "set_route"};
}
```

и `kTransportationHistory` — список действий истории сущности.

Имена действий пишутся только в `service.yaml`. Опечатка в константе или
запись чужой модели (`Record(..., audit::kSetRoute, request, payment)`) —
ошибка компиляции.

## Запись и чтение

```cpp
platform::audit::Record(transaction, organization, identity, audit::kSetRoute, request, result);
```

Инициатор (`Identity::ActorId()` и имя) — обязательный аргумент. Запрос
пишется всегда, даже если почти повторяет снимок: так запись журнала у всех
сервисов одинаковая.
Идентификатор сущности берётся из `result.id`, редакция — из `result.revision`,
если такое поле есть. У моделей без `id` (например, настройки организации)
идентификатор передаётся явно:
`Record(transaction, organization, identity, audit::kUpdateShipmentRules, organization, request, rules)`.

История читается одним общим запросом, новые записи первыми:

```cpp
const auto entries = platform::audit::List(
    transaction, organization, audit::kTransportationHistory, id, request.before, request.limit);
```

`Entry` содержит `Request`, `Snapshot` и `Previous` (снимок предыдущей записи
истории, для показа «было → стало») в JSON; ответ ручки собирает
конвертер сервиса.
