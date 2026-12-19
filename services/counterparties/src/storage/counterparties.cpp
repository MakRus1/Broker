#include <counterparties/sql_queries.hpp>
#include <storage/counterparties.hpp>
#include <string>
#include <userver/storages/postgres/io/uuid.hpp>

namespace counterparties::storage {
namespace pg = userver::storages::postgres;

namespace {
struct SummaryRow {
    boost::uuids::uuid Id;
    std::string Name;
    bool Archived;
};
}  // namespace

std::vector<models::CounterpartySummary> GetBatch(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    const auto rows = cluster->Execute(
        pg::ClusterHostType::kMaster, sql::kGetCounterpartiesBatch, organization, ids);
    std::vector<models::CounterpartySummary> result;
    result.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<SummaryRow>(pg::kRowTag))
        result.push_back({.id = row.Id, .name = row.Name, .archived = row.Archived});
    return result;
}
}  // namespace counterparties::storage
