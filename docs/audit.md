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
запись чужой модели (`Record(..., audit::kSetRoute, payment.id, payment.revision, request, payment)`) —
ошибка компиляции.

## Запись и чтение

```cpp
platform::audit::Record(transaction, organization, identity, audit::kSetRoute, result.id,
    result.revision, request, result);
```

Инициатор (`Identity::ActorId()` и имя) — обязательный аргумент. Запрос
пишется всегда, даже если почти повторяет снимок: так запись журнала у всех
сервисов одинаковая.
Идентификатор и редакция сущности передаются явно: у настроек организации
идентификатор — сама организация, у счёта редакция лежит в `result.invoice.revision`,
а у сущностей без редакций передаётся `std::nullopt`.

История читается одним общим запросом, новые записи первыми:

```cpp
const auto entries = platform::audit::List(
    transaction, organization, audit::kTransportationHistory, id, request.before, request.limit);
```

`Entry` содержит `Request`, `After` и `Before` (снимок предыдущей записи
истории, для показа «было → стало») в JSON; ответ ручки собирает
конвертер сервиса.

## Связанные сущности

Изменение одной сущности может касаться истории другой: платёж меняет оплату
счетов, включение услуги в счёт видно в истории услуги. Такие сущности
передаются последним аргументом `Record` и пишутся в `related_ids`:

```cpp
platform::audit::Record(transaction, organization, identity, audit::kUpdatePayment,
    result.payment.id, result.payment.revision, request, result,
    domain::ChangedInvoices(paid_before, domain::EffectiveAllocations(result)));
```

Чтобы запись попала в историю связанной сущности, её действие перечисляется
в истории этой сущности. `history` может быть списком или таблицей именованных
историй, если их несколько (например, с правами на связанные документы и без):

```yaml
audit:
  invoice:
    model: InvoiceDetails
    actions: [create_invoice, update_invoice]
    history:
      invoice: [create_invoice, update_invoice]
      invoice_with_payments: [create_invoice, update_invoice, create_payment, update_payment]
```

`List` возвращает записи самой сущности и связанные с ней; `Entry::Entity` и
`Entry::EntityId` говорят, чья это запись, а `Before` — предыдущий снимок той же
сущности.

## Снимок конкретной редакции

Журнал хранит снимок каждой записанной редакции, поэтому таблица сущности держит
только текущую строку, а старую редакцию, на которую кто-то ссылается, читают
из журнала:

```cpp
const auto snapshots = platform::audit::FindRevisions(
    cluster, organization, audit::kRfqHistory, {{rfq_id, revision}});
```

`FindRevisions` возвращает снимки (JSON) по парам (id, редакция) одним запросом;
пар, которых нет в журнале, нет в результате. Так Sales читает версии RFQ,
на которые ссылаются котировки предложения.

## Изменения схемы

`schema.sql` — всегда последняя версия таблицы (`vN` в первой строке); новый
сервис получает её одной миграцией. Сервисам, где таблица уже создана, изменение
дописывается отдельной миграцией вручную (как `Vxxxx__change_log_related_ids.sql`
для v2).
