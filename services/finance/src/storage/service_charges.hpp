#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <models/reporting_charge_row.hpp>
#include <models/service_charge_total_row.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <string>
#include <userver/formats/json/value.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL услуги. Правила и сообщения об ошибках — у вызывающего сценария.
namespace finance::storage::service_charges {
namespace pg = userver::storages::postgres;

// Блокирует услуги в едином порядке по id. Услуги, которых нет в организации, пропускаются.
std::vector<models::pg::ServiceChargeRaw> Lock(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids);

// Сохранённая услуга или nullopt, если такая уже есть (Create) или редакция изменилась (Update).
std::optional<models::pg::ServiceChargeRaw> Create(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ServiceChargeRaw& charge);
std::optional<models::pg::ServiceChargeRaw> Update(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ServiceChargeRaw& charge,
    std::int64_t expected_revision);

std::optional<models::pg::ServiceChargeRaw> Find(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);

// Услуги поставки или перевозки: страница на limit + 1 строку.
std::vector<models::ServiceCharge> List(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::ListServiceChargesRequest& request);
// Счета, в которые включены услуги.
std::vector<models::ServiceChargeInvoice> Invoices(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<models::ServiceCharge>& charges);
std::vector<models::ServiceChargeInvoice> Invoices(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const std::vector<models::ServiceCharge>& charges);
// Итоги услуг области по валютам.
std::vector<models::ServiceChargeTotalRow> Totals(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::ListServiceChargesRequest& request);
// Услуги области для пересчёта в валюту отчётности.
std::vector<models::ReportingChargeRow> ReportingCharges(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::ListServiceChargesRequest& request);

// Регистрирует ключ переноса; false, если ключ уже был использован.
bool RegisterImport(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& producer, const boost::uuids::uuid& import_id,
    const userver::formats::json::Value& document);
// Документ, сохранённый при первом переносе с этим ключом.
userver::formats::json::Value FindImport(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::string& producer,
    const boost::uuids::uuid& import_id);
}  // namespace finance::storage::service_charges
