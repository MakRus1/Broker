#include <finance/sql_queries.hpp>
#include <storage/financial_labels.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::financial_labels {
std::optional<models::pg::FinancialLabelRaw> Create(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::FinancialLabelRaw& label) {
    return transaction.Execute(sql::kCreateFinancialLabel, organization, label)
        .AsOptionalSingleRow<models::pg::FinancialLabelRaw>();
}

std::optional<models::pg::FinancialLabelRaw> Update(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::FinancialLabelRaw& label,
    std::int64_t expected_revision) {
    return transaction.Execute(sql::kUpdateFinancialLabel, organization, label, expected_revision)
        .AsOptionalSingleRow<models::pg::FinancialLabelRaw>();
}

std::optional<models::pg::FinancialLabelRaw> Find(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return transaction.Execute(sql::kGetFinancialLabel, organization, id)
        .AsOptionalSingleRow<models::pg::FinancialLabelRaw>();
}

std::optional<models::pg::FinancialLabelRaw> Find(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetFinancialLabel, organization, id)
        .AsOptionalSingleRow<models::pg::FinancialLabelRaw>();
}
}  // namespace finance::storage::financial_labels
