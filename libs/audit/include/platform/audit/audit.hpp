#pragma once
#include <array>
#include <boost/uuid/uuid.hpp>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <platform/audit/field.hpp>
#include <platform/auth/identity.hpp>
#include <span>
#include <string>
#include <string_view>
#include <userver/formats/json/value.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/io/chrono.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// Журнал изменений change_log: кто, что и с каким результатом изменил.
// Таблица создаётся миграцией из libs/audit/postgresql/schema.sql (service.yaml: libraries:
// [audit]).
namespace platform::audit {
namespace pg = userver::storages::postgres;

// Действие над сущностью. Snapshot связывает действие с моделью, которая кладётся
// в журнал: запись чужой модели — ошибка компиляции.
template <typename Snapshot> struct Action {
    std::string_view Entity;
    std::string_view Name;

    // В списке действий истории действие стоит своим именем.
    constexpr operator std::string_view() const {
        return Name;
    }
};

template <typename Snapshot> struct Entity;
struct Entry;

// Записи другой сущности в истории (например, позиции поставки в истории поставки):
// их снимки сравниваются по своим полям.
struct HistoryPart {
    std::string_view Entity{};
    std::span<const HistoryField> Fields{};
};

// Дописывает событие истории сверх описания: особые поля события и изменения, которые
// не выводятся из снимков. Вызывается как extra(entry, event, changes) до перевода
// изменений в модель API.
struct NoExtra {
    template <typename... Args> constexpr void operator()(Args&&...) const {}
};

// История сущности: какие действия показываются и как сравниваются снимки.
// В список можно включить действия других сущностей: тогда в историю попадут их записи,
// связанные с этой сущностью (related в Record). Объявляется через Entity::History и
// дополняется: Items — вложенные списки, With — поля записей другой сущности,
// Root — снимок вложен в обёртку, PreviousIsBefore — снимок «до» без проверки редакций.
template <typename Snapshot, std::size_t N, std::size_t F = 0> struct History {
    static constexpr std::size_t kCapacity = 4;

    std::string_view Entity;
    std::array<std::string_view, N> Actions;
    std::array<HistoryField, F> Fields{};
    std::array<HistoryItems, kCapacity> Lists{};
    std::size_t ListCount = 0;
    std::array<HistoryPart, kCapacity> Parts{};
    std::size_t PartCount = 0;
    std::string_view RootPath{};
    bool TrustPrevious = false;

    // Вложенный список снимка, элементы которого узнаются по ключу (участки маршрута).
    constexpr History Items(const HistoryItems& items) const {
        if (ListCount == kCapacity)
            throw "History: не больше 4 вложенных списков";
        auto result = *this;
        result.Lists[result.ListCount++] = items;
        return result;
    }

    // Записи сущности other в этой истории сравниваются по fields.
    template <typename Other>
    constexpr History With(
        const ::platform::audit::Entity<Other>& other, std::span<const HistoryField> fields) const {
        if (PartCount == kCapacity)
            throw "History: не больше 4 других сущностей";
        auto result = *this;
        result.Parts[result.PartCount++] = {.Entity = other.Name, .Fields = fields};
        return result;
    }

    // Поля сущности лежат в снимке по пути root (у счёта — invoice). Пути Items — от корня
    // снимка.
    constexpr History Root(std::string_view root) const {
        auto result = *this;
        result.RootPath = root;
        return result;
    }

    // Снимок «до» — предыдущая запись истории, даже если редакции идут с пропуском. Только
    // для сущностей, все изменения которых журналируются (иначе «до» может быть неверным).
    constexpr History PreviousIsBefore() const {
        auto result = *this;
        result.TrustPrevious = true;
        return result;
    }

    // Страница событий истории (новые первыми) в модели API Event (HistoryEvent из
    // schemas/openapi/history.yaml). Request — HistoryRequest: id, before, limit.
    // Определения — в platform/audit/changes.hpp.
    template <typename Event, typename Request, typename Extra = NoExtra>
    std::vector<Event> Read(pg::Transaction& transaction, const boost::uuids::uuid& organization,
        const Request& request, Extra extra = {}) const;

    template <typename Event, typename Extra = NoExtra>
    std::vector<Event> Read(pg::Transaction& transaction, const boost::uuids::uuid& organization,
        const boost::uuids::uuid& id, std::optional<std::int64_t> before, std::int64_t limit,
        Extra extra = {}) const;

    // События по уже прочитанным записям журнала.
    template <typename Event, typename Extra = NoExtra>
    std::vector<Event> Events(const std::vector<Entry>& entries, Extra extra = {}) const;
};

// Сущность журнала: имя в change_log.entity и модель снимка. Действия и истории
// выводятся из неё, поэтому имя и модель пишутся один раз:
//   inline constexpr Entity<models::Counterparty> kCounterparty{"counterparty"};
//   inline constexpr auto kCreateCounterparty = kCounterparty.Action("create_counterparty");
//   inline constexpr auto kCounterpartyHistory = kCounterparty.History(
//       {kCreateCounterparty, kUpdateCounterparty}, {{.Name = "name"}, ...});
template <typename Snapshot> struct Entity {
    std::string_view Name;

    constexpr ::platform::audit::Action<Snapshot> Action(std::string_view action) const {
        return {Name, action};
    }

    template <std::size_t N, std::size_t F>
    constexpr ::platform::audit::History<Snapshot, N, F> History(
        const std::string_view (&actions)[N], const HistoryField (&fields)[F]) const {
        ::platform::audit::History<Snapshot, N, F> result{Name, {}, {}};
        for (std::size_t index = 0; index < N; ++index)
            result.Actions[index] = actions[index];
        for (std::size_t index = 0; index < F; ++index)
            result.Fields[index] = fields[index];
        return result;
    }
};

struct Entry {
    std::int64_t Id{};
    // Сущность записи: сама сущность истории или связанная с ней.
    std::string Entity;
    boost::uuids::uuid EntityId;
    std::optional<std::int64_t> Revision;
    std::string Action;
    std::string Actor;
    std::string ActorName;
    userver::formats::json::Value Request;
    // Снимок сущности после изменения (колонка snapshot).
    userver::formats::json::Value After;
    // Снимок до изменения: After предыдущей записи истории; нет у первой записи.
    std::optional<userver::formats::json::Value> Before;
    pg::TimePointTz OccurredAt;
};

namespace detail {
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> revision, std::string_view action,
    const platform::auth::Identity& actor, userver::formats::json::Value request,
    userver::formats::json::Value snapshot, const std::vector<boost::uuids::uuid>& related);

std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    const std::vector<std::string_view>& actions, std::optional<std::int64_t> before,
    std::int64_t limit);
}  // namespace detail

// Записывает изменение сущности entity_id в транзакции, которая его делает. revision —
// редакция сущности после изменения (std::nullopt, если у сущности нет редакций). related —
// другие сущности, в историю которых попадает изменение (например, счета, которые оплатил
// платёж).
template <typename Snapshot, typename Request>
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const Action<Snapshot>& action,
    const boost::uuids::uuid& entity_id, std::optional<std::int64_t> revision,
    const Request& request, const Snapshot& snapshot,
    const std::vector<boost::uuids::uuid>& related = {}) {
    detail::Record(transaction, organization, action.Entity, entity_id, revision, action.Name,
        actor, userver::formats::json::ValueBuilder(request).ExtractValue(),
        userver::formats::json::ValueBuilder(snapshot).ExtractValue(), related);
}

// То же, когда id и редакция берутся из снимка (поля id и revision модели).
template <typename Snapshot, typename Request>
    requires requires(const Snapshot& snapshot) {
        snapshot.id;
        snapshot.revision;
    }
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const Action<Snapshot>& action, const Request& request,
    const Snapshot& snapshot, const std::vector<boost::uuids::uuid>& related = {}) {
    Record(transaction, organization, actor, action, snapshot.id,
        std::optional<std::int64_t>{snapshot.revision}, request, snapshot, related);
}

// История сущности (с записями связанных сущностей), новые записи первыми.
template <typename Snapshot, std::size_t N, std::size_t F>
std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const History<Snapshot, N, F>& history, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> before, std::int64_t limit) {
    return detail::List(transaction, organization, history.Entity, entity_id,
        {history.Actions.begin(), history.Actions.end()}, before, limit);
}

}  // namespace platform::audit
