#pragma once
#include <array>
#include <boost/uuid/uuid.hpp>
#include <cstddef>
#include <cstdint>
#include <map>
#include <optional>
#include <platform/auth/identity.hpp>
#include <set>
#include <string>
#include <string_view>
#include <userver/formats/json/value.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/io/chrono.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <utility>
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
// по умолчанию все действия сущности, либо списки audit.<сущность>.history. В список можно
// включить действия других сущностей: тогда в историю попадут их записи, связанные с этой
// сущностью (related в Record).
template <typename Snapshot, std::size_t N> struct History {
    std::string_view Entity;
    std::array<std::string_view, N> Actions;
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

// Сущность в конкретной редакции: (id, редакция).
using RevisionKey = std::pair<boost::uuids::uuid, std::int64_t>;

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

std::map<RevisionKey, userver::formats::json::Value> FindRevisions(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, std::string_view entity,
    const std::set<RevisionKey>& keys);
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

// История сущности (с записями связанных сущностей), новые записи первыми.
template <typename Snapshot, std::size_t N>
std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const History<Snapshot, N>& history, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> before, std::int64_t limit) {
    return detail::List(transaction, organization, history.Entity, entity_id,
        {history.Actions.begin(), history.Actions.end()}, before, limit);
}

// Снимки сущности истории в запрошенных редакциях одним запросом. Журнал хранит снимок
// каждой записанной редакции, поэтому старые редакции читаются отсюда, а не из таблицы
// сущности. Редакций, которых нет в журнале, нет и в результате.
template <typename Snapshot, std::size_t N>
std::map<RevisionKey, userver::formats::json::Value> FindRevisions(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const History<Snapshot, N>& history,
    const std::set<RevisionKey>& keys) {
    return detail::FindRevisions(cluster, organization, history.Entity, keys);
}

}  // namespace platform::audit
