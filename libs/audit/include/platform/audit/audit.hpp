#pragma once
#include <array>
#include <boost/uuid/uuid.hpp>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <platform/auth/identity.hpp>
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

// Действие над сущностью. Константы генерируются из секции audit в service.yaml;
// Snapshot связывает действие с моделью, которая кладётся в журнал.
template <typename Snapshot> struct Action {
    std::string_view Entity;
    std::string_view Name;
};

// Действия, которые показываются в истории сущности. Генерируется из service.yaml:
// по умолчанию все действия сущности, либо список audit.<сущность>.history.
template <typename Snapshot, std::size_t N> struct History {
    std::string_view Entity;
    std::array<std::string_view, N> Actions;
};

struct Entry {
    std::int64_t Id{};
    std::optional<std::int64_t> Revision;
    std::string Action;
    std::string Actor;
    std::string ActorName;
    std::optional<userver::formats::json::Value> Request;
    userver::formats::json::Value Snapshot;
    pg::TimePointTz OccurredAt;
};

namespace detail {
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> revision, std::string_view action,
    const platform::auth::Identity& actor, std::optional<userver::formats::json::Value> request,
    userver::formats::json::Value snapshot);

std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    const std::vector<std::string_view>& actions, std::optional<std::int64_t> before,
    std::int64_t limit);
}  // namespace detail

// Записывает изменение в транзакции, которая его делает. Идентификатор и редакция берутся
// из snapshot.id и snapshot.revision; у моделей без revision редакция не пишется.
template <typename Snapshot, typename Request>
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const Action<Snapshot>& action, const Request& request,
    const Snapshot& snapshot) {
    std::optional<std::int64_t> revision;
    if constexpr (requires { snapshot.revision; })
        revision = snapshot.revision;
    detail::Record(transaction, organization, action.Entity, snapshot.id, revision, action.Name,
        actor, userver::formats::json::ValueBuilder(request).ExtractValue(),
        userver::formats::json::ValueBuilder(snapshot).ExtractValue());
}

// То же без запроса: когда снимок полностью описывает изменение (request в журнале — NULL).
template <typename Snapshot>
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& actor, const Action<Snapshot>& action,
    const Snapshot& snapshot) {
    std::optional<std::int64_t> revision;
    if constexpr (requires { snapshot.revision; })
        revision = snapshot.revision;
    detail::Record(transaction, organization, action.Entity, snapshot.id, revision, action.Name,
        actor, std::nullopt, userver::formats::json::ValueBuilder(snapshot).ExtractValue());
}

// История сущности, новые записи первыми.
template <typename Snapshot, std::size_t N>
std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const History<Snapshot, N>& history, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> before, std::int64_t limit) {
    return detail::List(transaction, organization, history.Entity, entity_id,
        {history.Actions.begin(), history.Actions.end()}, before, limit);
}

}  // namespace platform::audit
