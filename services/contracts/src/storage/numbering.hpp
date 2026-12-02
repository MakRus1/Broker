#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <openapi/models.hpp>
#include <optional>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/datetime/date.hpp>

// SQL нумерации договоров. Пока настройки не сохранены, действует шаблон по умолчанию с редакцией
// 0.
namespace contracts::storage::numbering {
namespace pg = userver::storages::postgres;

models::ContractNumbering Find(
    const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization);
models::ContractNumbering Find(
    pg::Transaction& transaction, const boost::uuids::uuid& organization);

// Сохраняет настройки при неизменной редакции; nullopt — редакция уже другая.
std::optional<models::ContractNumbering> Save(
    const pg::ClusterPtr& cluster, const models::UpdateContractNumberingRequest& request);

// Выдаёт следующий порядковый номер договора за период даты.
std::int64_t NextSequence(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    userver::utils::datetime::Date date, bool reset_yearly);

}  // namespace contracts::storage::numbering
