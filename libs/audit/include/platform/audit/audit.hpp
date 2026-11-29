#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <initializer_list>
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

struct Entry {
    std::int64_t Id{};
    std::optional<std::int64_t> Revision;
    std::string Action;
    std::string Actor;
    std::string ActorName;
    userver::formats::json::Value Request;
    userver::formats::json::Value Snapshot;
    pg::TimePointTz OccurredAt;
};

namespace detail {
void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> revision, std::string_view action,
    const platform::auth::Identity& actor, userver::formats::json::Value request,
    userver::formats::json::Value snapshot);

std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id, std::vector<std::string> actions,
    std::optional<std::int64_t> before, std::int64_t limit);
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

// История сущности, новые записи первыми. Попадают только перечисленные действия.
template <typename Snapshot>
std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::initializer_list<Action<Snapshot>> actions, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> before, std::int64_t limit) {
    std::vector<std::string> names;
    for (const auto& action : actions)
        names.emplace_back(action.Name);
    return detail::List(transaction, organization, actions.begin()->Entity, entity_id,
        std::move(names), before, limit);
}

}  // namespace platform::audit
