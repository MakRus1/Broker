#include <contracts/sql_queries.hpp>
#include <converters/contracts.hpp>
#include <platform/handler_error.hpp>
#include <storage/contracts.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace {
namespace models = contracts::models;
namespace pg = userver::storages::postgres;
namespace sql = contracts::sql;

std::optional<models::Contract> Read(const pg::ResultSet& rows) {
    const auto row = rows.AsOptionalSingleRow<models::pg::ContractRaw>();
    if (!row.has_value())
        return std::nullopt;
    return contracts::converters::Convert(*row);
}
}  // namespace

namespace contracts::storage::contracts {
models::Contract Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    auto contract =
        Read(cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetContract, organization, id));
    if (!contract.has_value())
        throw platform::ApiError<404>{"not_found", "Договор не найден"};
    return std::move(*contract);
}

bool Exists(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id) {
    return !transaction.Execute(sql::kGetContract, organization, id).IsEmpty();
}

std::optional<models::Contract> Save(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ContractRaw& value,
    std::int64_t expected_revision) {
    if (expected_revision == 0)
        return Read(transaction.Execute(sql::kCreateContract, organization, value));
    return Read(transaction.Execute(sql::kUpdateContract, organization, value, expected_revision));
}

}  // namespace contracts::storage::contracts
