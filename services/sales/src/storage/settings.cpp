#include <converters/settings.hpp>
#include <sales/sql_queries.hpp>
#include <storage/settings.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = sales::models;
namespace pg = userver::storages::postgres;

std::optional<models::SalesSettings> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<models::pg::SalesSettings>();
    if (!row.has_value())
        return std::nullopt;
    return sales::converters::ToSalesSettings(*row);
}

models::SalesSettings OrEmpty(std::optional<models::SalesSettings> settings) {
    if (!settings.has_value())
        return {.revision = 0, .stages = {}};
    return std::move(*settings);
}
}  // namespace

namespace sales::storage::settings {
models::SalesSettings Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization) {
    return OrEmpty(
        Read(cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetSettings, organization)));
}

models::SalesSettings Find(pg::Transaction& transaction, const boost::uuids::uuid& organization) {
    return OrEmpty(Read(transaction.Execute(sql::kGetSettings, organization)));
}

void Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization) {
    transaction.Execute(sql::kLockSettings, organization);
}

std::optional<models::SalesSettings> Save(
    pg::Transaction& transaction, const models::UpdateSalesSettingsRequest& request) {
    return Read(
        transaction.Execute(sql::kSaveSettings, request.organization_id, request.expected_revision,
            userver::formats::json::ValueBuilder(request.stages).ExtractValue(),
            request.inquiry_number_template, request.reset_number_yearly));
}

}  // namespace sales::storage::settings
