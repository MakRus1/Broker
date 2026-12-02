#include <contracts/sql_queries.hpp>
#include <converters/numbering.hpp>
#include <platform/document_number.hpp>
#include <storage/numbering.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = contracts::models;
namespace pg = userver::storages::postgres;
namespace sql = contracts::sql;

std::optional<models::ContractNumbering> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<models::NumberingRow>(pg::kRowTag);
    if (!row.has_value())
        return std::nullopt;
    return contracts::converters::Convert(*row);
}

models::ContractNumbering OrDefault(std::optional<models::ContractNumbering> numbering) {
    if (!numbering.has_value())
        return {
            .number_template = "Д-{sequence}/{yyyy}", .reset_number_yearly = false, .revision = 0};
    return std::move(*numbering);
}
}  // namespace

namespace contracts::storage::numbering {
models::ContractNumbering Find(
    const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization) {
    return OrDefault(
        Read(cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetNumbering, organization)));
}

models::ContractNumbering Find(
    pg::Transaction& transaction, const boost::uuids::uuid& organization) {
    return OrDefault(Read(transaction.Execute(sql::kGetNumbering, organization)));
}

std::optional<models::ContractNumbering> Save(
    const pg::ClusterPtr& cluster, const models::UpdateContractNumberingRequest& request) {
    return Read(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kSaveNumbering, request.organization_id,
            request.number_template, request.reset_number_yearly, request.expected_revision));
}

std::int64_t NextSequence(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    userver::utils::datetime::Date date, bool reset_yearly) {
    return transaction
        .Execute(sql::kNextDocumentNumber, organization, std::string{"contract"},
            platform::DocumentNumberPeriod(date, reset_yearly))
        .AsSingleRow<std::int64_t>();
}

}  // namespace contracts::storage::numbering
