#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/rfqs.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace sales::storage::rfqs {
namespace {
models::Rfq Require(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<userver::formats::json::Value>();
    if (!row.has_value())
        throw ApiError<404>{"rfq_not_found", "Запрос ставок не найден в организации"};
    return models::ParseModelJson(*row, std::type_identity<models::Rfq>{});
}
}  // namespace

models::Rfq Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetRfq, organization, id));
}

models::Rfq FindRevision(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t revision) {
    return Require(cluster->Execute(
        pg::ClusterHostType::kMaster, sql::kGetRfqRevision, organization, id, revision));
}

}  // namespace sales::storage::rfqs
