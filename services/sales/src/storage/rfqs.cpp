#include <models/errors.hpp>
#include <sales/sql_queries.hpp>
#include <storage/rfqs.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;
using sales::ApiError;

std::optional<models::Rfq> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<userver::formats::json::Value>();
    if (!row.has_value())
        return std::nullopt;
    return models::ParseModelJson(*row, std::type_identity<models::Rfq>{});
}

models::Rfq Require(const pg::ResultSet& rows) {
    auto rfq = Read(rows);
    if (!rfq.has_value())
        throw ApiError<404>{"rfq_not_found", "Запрос ставок не найден в организации"};
    return std::move(*rfq);
}
}  // namespace

namespace sales::storage::rfqs {
models::Rfq Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return Require(cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetRfq, organization, id));
}

models::Rfq FindRevision(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id, std::int64_t revision) {
    return Require(cluster->Execute(
        pg::ClusterHostType::kMaster, sql::kGetRfqRevision, organization, id, revision));
}

std::optional<models::Rfq> FindIfExists(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return Read(transaction.Execute(sql::kGetRfq, organization, id));
}

std::vector<models::Rfq> List(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id) {
    const auto rows =
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kListRfqs, organization, inquiry_id);
    std::vector<models::Rfq> result;
    result.reserve(rows.Size());
    for (const auto& row : rows.AsSetOf<userver::formats::json::Value>())
        result.push_back(models::ParseModelJson(row, std::type_identity<models::Rfq>{}));
    return result;
}

std::int64_t Count(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& inquiry_id) {
    return transaction.Execute(sql::kCountRfqs, organization, inquiry_id)
        .AsSingleRow<std::int64_t>();
}

bool Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::Rfq& rfq, std::int64_t expected) {
    return !transaction
                .Execute(sql::kSaveRfq, organization,
                    userver::formats::json::ValueBuilder(rfq).ExtractValue(), expected)
                .IsEmpty();
}

}  // namespace sales::storage::rfqs
