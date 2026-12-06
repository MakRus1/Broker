# Журнал изменений (`libs/audit`)

Кто, что и с каким результатом изменил, записывается в одну таблицу
`change_log` в БД сервиса. Запись идёт в той же транзакции, что и само
изменение.

## Подключение

```yaml
libraries: [common, audit]
```

`make gen` добавляет зависимость `broker_audit` в CMake и очередную миграцию
`Vxxxx__create_change_log.sql` со стандартной таблицей из
`libs/audit/postgresql/schema.sql`.

## Описание сущности

Сущность, её действия и историю сервис описывает на C++ в `src/domain/audit.hpp`
(пример: `services/counterparties/src/domain/audit.hpp`). Имя сущности и модель снимка
пишутся один раз, действия и история выводятся из сущности, размеры списков считает
компилятор:

```cpp
namespace counterparties::audit {
inline constexpr Entity<models::Counterparty> kCounterparty{"counterparty"};
inline constexpr auto kCreateCounterparty = kCounterparty.Action("create_counterparty");
inline constexpr auto kUpdateCounterparty = kCounterparty.Action("update_counterparty");

inline constexpr auto kCounterpartyHistory = kCounterparty.History(
    {kCreateCounterparty, kUpdateCounterparty},          // какие действия показываются
    {{.Name = "name"}, {.Name = "country_code", .Kind = Kind::Code}});  // какие поля сравниваются
}
```

Модель в `Entity<Model>` связывает действие со снимком: запись чужой модели
(`Record(..., audit::kSetRoute, request, payment)`) — ошибка компиляции.

`make gen` проверяет имена в `src/**/audit.hpp`: сущности и действия — в snake_case,
действия сервиса не повторяются (иначе в истории смешались бы записи разных действий).

## Запись

```cpp
platform::audit::Record(transaction, organization, identity, audit::kSetRoute, request, result);
```

Идентификатор и редакция берутся из полей `id` и `revision` снимка. Если их там
нет (у настроек организации идентификатор — сама организация, у счёта редакция
лежит в `result.invoice.revision`), их передают явно. Редакция обязательна: у каждой
сущности с историей есть редакция, а `change_log.revision` — `NOT NULL`.

```cpp
platform::audit::Record(transaction, organization, identity, audit::kUpdateInvoice,
    result.invoice.id, result.invoice.revision, request, result);
```

Инициатор (`Identity::ActorId()` и имя) — обязательный аргумент. Запрос
пишется всегда, даже если почти повторяет снимок: так запись журнала у всех
сервисов одинаковая.

## Ручка истории

Ручка истории остаётся в сервисе: у неё своё `x-permission` и своя проверка,
что сущность есть в организации. Схемы общие — `schemas/openapi/history.yaml`
(`HistoryRequest`, `HistoryEvent`, `HistoryChange`); сервис и BFF ссылаются на
них относительной ссылкой, а не копируют:

```yaml
requestBody:
  content:
    application/json:
      schema:
        $ref: ../../../../schemas/openapi/history.yaml#/HistoryRequest
```

Компонент проверяет наличие сущности и читает страницу событий:

```cpp
if (transaction.Execute(sql::kGetCounterparty, organization, request.id).IsEmpty())
    throw platform::ApiError<404>{"not_found", "Контрагент не найден"};
auto events = audit::kCounterpartyHistory.Read<models::HistoryEvent>(transaction, organization, request);
```

`Read` читает журнал (`List`) и сравнивает снимки «до» и «после» по описанию
истории. Сложные истории описываются там же (пример — `services/logistics/src/domain/audit.hpp`):

```cpp
inline constexpr auto kShipmentHistory =
    kShipment.History({kCreateShipment, kUpdateShipment, kAddItem, kUpdateItem}, kShipmentFields)
        .Items(kRoute)                     // вложенный список: участки маршрута по id
        .With(kShipmentItem, kItemFields)  // записи другой сущности — по её полям
        .PreviousIsBefore();               // «до» — предыдущая запись, даже с пропуском редакций
```

`.Root("invoice")` — поля сущности вложены в снимок (у счёта рядом лежат услуги).
Событие получает `entity` и `entity_id` записи.

То, что не выводится из снимков (особые поля события, изменения связанных
документов), дописывает лямбда — последний аргумент `Read`:

```cpp
history.Read<models::HistoryEvent>(transaction, organization, request,
    [](const platform::audit::Entry& entry, auto& event, std::vector<platform::audit::Change>& changes) {
        // entry — запись журнала, event — событие до заполнения общих полей,
        // changes — изменения по описанию истории.
    });
```

BFF проксирует ответ через `ConvertHistoryEvents`.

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
в истории этой сущности. Историй у сущности может быть несколько (например, с
правами на связанные документы и без):

```cpp
inline constexpr auto kInvoiceHistory =
    kInvoice.History({kCreateInvoice, kUpdateInvoice}, kInvoiceFields).Root("invoice");
inline constexpr auto kInvoiceWithPaymentsHistory = kInvoice.History(
    {kCreateInvoice, kUpdateInvoice, kCreatePayment, kUpdatePayment}, kInvoiceFields).Root("invoice");
```

Что запись связанной сущности изменила для читаемой (оплата счёта платежом), дописывает
лямбда `Read` (пример — `services/finance/src/components/financial_history.cpp`).

`List` возвращает записи самой сущности и связанные с ней; `Entry::Entity` и
`Entry::EntityId` говорят, чья это запись, а `Before` — предыдущий снимок той же
сущности.

## Изменения схемы

`schema.sql` — всегда последняя версия таблицы (`vN` в первой строке); новый
сервис получает её одной миграцией. Сервисам, где таблица уже создана, изменение
дописывается отдельной миграцией вручную (как `Vxxxx__change_log_related_ids.sql`
для v2).
