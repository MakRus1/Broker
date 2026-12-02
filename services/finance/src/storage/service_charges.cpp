#include <converters/service_charge.hpp>
#include <finance/sql_queries.hpp>
#include <storage/financial_labels.hpp>
#include <storage/service_charges.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::service_charges {
std::vector<models::pg::ServiceChargeRaw> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    return transaction.Execute(sql::kLockServiceCharges, organization, ids)
        .AsContainer<std::vector<models::pg::ServiceChargeRaw>>();
}

std::optional<models::pg::ServiceChargeRaw> Create(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ServiceChargeRaw& charge) {
    return transaction.Execute(sql::kCreateServiceCharge, organization, charge)
        .AsOptionalSingleRow<models::pg::ServiceChargeRaw>();
}

std::optional<models::pg::ServiceChargeRaw> Update(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ServiceChargeRaw& charge,
    std::int64_t expected_revision) {
    return transaction.Execute(sql::kUpdateServiceCharge, organization, charge, expected_revision)
        .AsOptionalSingleRow<models::pg::ServiceChargeRaw>();
}

std::optional<models::pg::ServiceChargeRaw> Find(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    return cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetServiceCharge, organization, id)
        .AsOptionalSingleRow<models::pg::ServiceChargeRaw>();
}

std::vector<models::ServiceCharge> List(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::ListServiceChargesRequest& request) {
    const auto& scope = request.scope;
    auto result = converters::ConvertServiceCharges(
        transaction.Execute(sql::kListServiceCharges, organization, scope.shipment_id,
            scope.transportation_id, request.after, request.include_archived, request.limit + 1));
    financial_labels::NameCharges(transaction, organization, result);
    return result;
}

std::vector<models::ServiceChargeInvoice> Invoices(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<models::ServiceCharge>& charges) {
    return converters::ConvertServiceChargeInvoices(transaction.Execute(
        sql::kListServiceChargeInvoices, organization, converters::ServiceChargeIds(charges)));
}

std::vector<models::ServiceChargeInvoice> Invoices(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const std::vector<models::ServiceCharge>& charges) {
    return converters::ConvertServiceChargeInvoices(cluster->Execute(pg::ClusterHostType::kMaster,
        sql::kListServiceChargeInvoices, organization, converters::ServiceChargeIds(charges)));
}

std::vector<models::ServiceChargeTotalRow> Totals(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::ListServiceChargesRequest& request) {
    return transaction
        .Execute(sql::kServiceChargeTotals, organization, request.scope.shipment_id,
            request.scope.transportation_id)
        .AsContainer<std::vector<models::ServiceChargeTotalRow>>(pg::kRowTag);
}

std::vector<models::ReportingChargeRow> ReportingCharges(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::ListServiceChargesRequest& request) {
    return transaction
        .Execute(sql::kReportingServiceCharges, organization, request.scope.shipment_id,
            request.scope.transportation_id)
        .AsContainer<std::vector<models::ReportingChargeRow>>(pg::kRowTag);
}

bool RegisterImport(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& producer, const boost::uuids::uuid& import_id,
    const userver::formats::json::Value& document) {
    return !transaction
                .Execute(
                    sql::kRegisterServiceChargeImport, organization, producer, import_id, document)
                .IsEmpty();
}

userver::formats::json::Value FindImport(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::string& producer,
    const boost::uuids::uuid& import_id) {
    return transaction.Execute(sql::kGetServiceChargeImport, organization, producer, import_id)
        .AsSingleRow<userver::formats::json::Value>();
}
}  // namespace finance::storage::service_charges
