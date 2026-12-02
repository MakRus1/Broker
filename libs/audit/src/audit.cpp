#include <platform/audit/audit.hpp>
#include <platform_audit_sql/sql_queries.hpp>
#include <tuple>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <vector>

namespace platform::audit::detail {
namespace sql = platform_audit_sql::sql;

void Record(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    std::optional<std::int64_t> revision, std::string_view action,
    const platform::auth::Identity& actor, userver::formats::json::Value request,
    userver::formats::json::Value snapshot, const std::vector<boost::uuids::uuid>& related) {
    transaction.Execute(sql::kRecord, organization, entity, entity_id, revision, action,
        actor.ActorId(), actor.DisplayName, request, snapshot, related);
}

std::vector<Entry> List(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::string_view entity, const boost::uuids::uuid& entity_id,
    const std::vector<std::string_view>& actions, std::optional<std::int64_t> before,
    std::int64_t limit) {
    return transaction.Execute(sql::kList, organization, entity, entity_id, actions, before, limit)
        .AsContainer<std::vector<Entry>>(pg::kRowTag);
}

std::map<RevisionKey, userver::formats::json::Value> FindRevisions(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, std::string_view entity,
    const std::set<RevisionKey>& keys) {
    std::map<RevisionKey, userver::formats::json::Value> result;
    if (keys.empty())
        return result;
    std::vector<boost::uuids::uuid> ids;
    std::vector<std::int64_t> revisions;
    for (const auto& [id, revision] : keys) {
        ids.push_back(id);
        revisions.push_back(revision);
    }
    const auto rows = cluster->Execute(
        pg::ClusterHostType::kMaster, sql::kFindRevisions, organization, entity, ids, revisions);
    for (auto [id, revision, snapshot] :
        rows.AsContainer<std::vector<
            std::tuple<boost::uuids::uuid, std::int64_t, userver::formats::json::Value>>>(
            pg::kRowTag))
        result.emplace(RevisionKey{id, revision}, std::move(snapshot));
    return result;
}

}  // namespace platform::audit::detail
