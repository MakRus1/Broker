#include <finance/sql_queries.hpp>
#include <storage/financial_labels.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::financial_labels {
namespace {
std::vector<boost::uuids::uuid> LabelIds(const std::vector<models::ServiceCharge>& charges) {
    std::vector<boost::uuids::uuid> result;
    result.reserve(charges.size());
    for (const auto& charge : charges)
        result.push_back(charge.label_id);
    return result;
}

void ApplyNames(const pg::ResultSet& rows, std::vector<models::ServiceCharge>& charges) {
    std::map<boost::uuids::uuid, std::string> names;
    for (auto& label : rows.AsContainer<std::vector<models::pg::FinancialLabelRaw>>())
        names.emplace(label.Id, std::move(label.Name));
    for (auto& charge : charges)
        charge.label_name = names.at(charge.label_id);
}
}  // namespace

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

std::map<boost::uuids::uuid, models::pg::FinancialLabelRaw> Find(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    std::map<boost::uuids::uuid, models::pg::FinancialLabelRaw> result;
    for (auto& label : transaction.Execute(sql::kGetFinancialLabels, organization, ids)
                           .AsContainer<std::vector<models::pg::FinancialLabelRaw>>())
        result.emplace(label.Id, std::move(label));
    return result;
}

void NameCharges(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::vector<models::ServiceCharge>& charges) {
    if (charges.empty())
        return;
    ApplyNames(
        transaction.Execute(sql::kGetFinancialLabels, organization, LabelIds(charges)), charges);
}

void NameCharges(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    std::vector<models::ServiceCharge>& charges) {
    if (charges.empty())
        return;
    ApplyNames(cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetFinancialLabels,
                   organization, LabelIds(charges)),
        charges);
}
}  // namespace finance::storage::financial_labels
