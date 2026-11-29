#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/pg/financial_label_raw.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <optional>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// SQL услуги и её метки. Правила и сообщения об ошибках — у вызывающего сценария.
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

// Финансовая метка услуги.
std::optional<models::pg::FinancialLabelRaw> FindLabel(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& label_id);
}  // namespace finance::storage::service_charges
