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

Действия и поля истории сервис описывает на C++ в `src/domain/audit.hpp`,
в одном месте (пример: `services/counterparties/src/domain/audit.hpp`):

```cpp
namespace counterparties::audit {
inline constexpr Action<models::Counterparty> kCreateCounterparty{
    "counterparty", "create_counterparty"};   // вид сущности и действие в change_log

inline constexpr platform::audit::History<models::Counterparty, 4> kCounterpartyHistory{
    "counterparty", {kCreateCounterparty.Name, kUpdateCounterparty.Name, ...}};

inline constexpr std::array<platform::audit::HistoryField, 12> kCounterpartyFields{{
    {.Name = "name"},
    {.Name = "country_code", .Kind = Kind::Code},
    ...
}};
}
```

Модель в `Action<Model>` связывает действие со снимком: запись чужой модели
(`Record(..., audit::kSetRoute, request, payment)`) — ошибка компиляции.

Сервисы, которые ещё не перенесены, описывают действия секцией `audit:` в
`service.yaml`; генератор делает из неё такой же заголовок `audit/actions.hpp`.

## Запись

```cpp
platform::audit::Record(transaction, organization, identity, audit::kSetRoute, request, result);
```

Идентификатор и редакция берутся из полей `id` и `revision` снимка. Если их там
нет (у настроек организации идентификатор — сама организация, у счёта редакция
лежит в `result.invoice.revision`, у сущностей без редакций — `std::nullopt`),
их передают явно:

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
них, а не копируют:

```yaml
requestBody:
  content:
    application/json:
      schema:
        $ref: ../../../../schemas/openapi/history.yaml#/HistoryRequest
```

Компонент читает журнал и собирает события по каталогу полей:

```cpp
const auto entries = platform::audit::List(
    transaction, organization, audit::kCounterpartyHistory, request.id, request.before, request.limit);
return platform::audit::Events<models::HistoryEvent>(entries, audit::kCounterpartyFields);
```

`Entry` содержит `Request`, `After` и `Before` (снимок предыдущей записи
истории) в JSON. `Events` сравнивает снимки «до» и «после» по полям; если
событию нужны вложенные списки или связанные сущности, изменения собираются
`Diff`/`ItemChanges` и передаются в `ConvertEvent`. BFF проксирует ответ
через `ConvertHistoryEvents`.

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
inline constexpr History<models::InvoiceDetails, 2> kInvoiceHistory{
    "invoice", {kCreateInvoice.Name, kUpdateInvoice.Name}};
inline constexpr History<models::InvoiceDetails, 4> kInvoiceWithPaymentsHistory{
    "invoice", {kCreateInvoice.Name, kUpdateInvoice.Name, kCreatePayment.Name, kUpdatePayment.Name}};
```

`List` возвращает записи самой сущности и связанные с ней; `Entry::Entity` и
`Entry::EntityId` говорят, чья это запись, а `Before` — предыдущий снимок той же
сущности.

## Изменения схемы

`schema.sql` — всегда последняя версия таблицы (`vN` в первой строке); новый
сервис получает её одной миграцией. Сервисам, где таблица уже создана, изменение
дописывается отдельной миграцией вручную (как `Vxxxx__change_log_related_ids.sql`
для v2).
