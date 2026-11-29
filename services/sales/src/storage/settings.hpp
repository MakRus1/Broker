#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

// SQL настроек продаж. Пока настройки не сохранены, действуют значения по умолчанию с редакцией 0.
namespace sales::storage::settings {
namespace pg = userver::storages::postgres;

models::SalesSettings Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization);
models::SalesSettings Find(pg::Transaction& transaction, const boost::uuids::uuid& organization);

// Блокирует настройки организации до конца транзакции, даже если их ещё нет.
void Lock(pg::Transaction& transaction, const boost::uuids::uuid& organization);

// Сохраняет настройки при неизменной редакции; nullopt — редакция уже другая.
std::optional<models::SalesSettings> Save(
    pg::Transaction& transaction, const models::UpdateSalesSettingsRequest& request);

}  // namespace sales::storage::settings
