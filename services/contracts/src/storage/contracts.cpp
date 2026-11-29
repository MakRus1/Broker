#include <contracts/sql_queries.hpp>
#include <converters/contracts.hpp>
#include <models/errors.hpp>
#include <storage/contracts.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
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
        throw ApiError<404>{"not_found", "Договор не найден"};
    return std::move(*contract);
}

std::optional<models::Contract> Save(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ContractRaw& value,
    std::int64_t expected_revision) {
    if (expected_revision == 0)
        return Read(transaction.Execute(sql::kCreateContract, organization, value));
    return Read(transaction.Execute(sql::kUpdateContract, organization, value, expected_revision));
}

void WriteHistory(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Contract& contract) {
    transaction.Execute(sql::kWriteContractHistory, organization, contract.id, contract.revision,
        actor, userver::formats::json::ValueBuilder(contract).ExtractValue());
}

}  // namespace contracts::storage::contracts
