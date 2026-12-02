#pragma once
#include <boost/uuid/uuid.hpp>
#include <map>
#include <models/pg/financial_label_raw.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL финансовой метки.
namespace finance::storage::financial_labels {
namespace pg = userver::storages::postgres;

// Сохранённая метка или nullopt, если такая уже есть (Create) или редакция изменилась (Update).
std::optional<models::pg::FinancialLabelRaw> Create(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::FinancialLabelRaw& label);
std::optional<models::pg::FinancialLabelRaw> Update(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::FinancialLabelRaw& label,
    std::int64_t expected_revision);

std::optional<models::pg::FinancialLabelRaw> Find(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);
std::optional<models::pg::FinancialLabelRaw> Find(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);
// Найденные метки по идентификатору; отсутствующих в организации в словаре нет.
std::map<boost::uuids::uuid, models::pg::FinancialLabelRaw> Find(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids);

// Подставляет в услуги текущие названия их меток: услуга хранит только идентификатор метки.
void NameCharges(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    std::vector<models::ServiceCharge>& charges);
void NameCharges(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    std::vector<models::ServiceCharge>& charges);
}  // namespace finance::storage::financial_labels
