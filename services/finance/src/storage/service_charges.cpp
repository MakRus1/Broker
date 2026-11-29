#include <finance/sql_queries.hpp>
#include <storage/service_charges.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::service_charges {
namespace {
template <typename Row> std::optional<Row> SingleRow(const pg::ResultSet& rows) {
    if (rows.IsEmpty())
        return std::nullopt;
    return rows.AsSingleRow<Row>();
}
}  // namespace

std::vector<models::pg::ServiceChargeRaw> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    return transaction.Execute(sql::kLockServiceCharges, organization, ids)
        .AsContainer<std::vector<models::pg::ServiceChargeRaw>>();
}

std::optional<models::pg::ServiceChargeRaw> Create(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ServiceChargeRaw& charge) {
    return SingleRow<models::pg::ServiceChargeRaw>(
        transaction.Execute(sql::kCreateServiceCharge, organization, charge));
}

std::optional<models::pg::ServiceChargeRaw> Update(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ServiceChargeRaw& charge,
    std::int64_t expected_revision) {
    return SingleRow<models::pg::ServiceChargeRaw>(
        transaction.Execute(sql::kUpdateServiceCharge, organization, charge, expected_revision));
}

std::optional<models::pg::ServiceChargeRaw> Find(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return SingleRow<models::pg::ServiceChargeRaw>(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetServiceCharge, organization, id));
}

std::optional<models::pg::FinancialLabelRaw> FindLabel(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& label_id) {
    return SingleRow<models::pg::FinancialLabelRaw>(
        transaction.Execute(sql::kGetFinancialLabel, organization, label_id));
}
}  // namespace finance::storage::service_charges
