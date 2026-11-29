#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <models/pg/contract_raw.hpp>
#include <openapi/models.hpp>
#include <optional>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

// SQL договоров и их истории редакций.
namespace contracts::storage::contracts {
namespace pg = userver::storages::postgres;

// Договор организации; 404, если его нет.
models::Contract Find(const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization,
    const boost::uuids::uuid& id);

// Создаёт договор при expected_revision == 0, иначе обновляет при неизменной редакции;
// nullopt — договор с таким id уже есть или редакция уже другая.
std::optional<models::Contract> Save(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const models::pg::ContractRaw& value,
    std::int64_t expected_revision);

// Записывает снимок сохранённой редакции; actor — Identity::ActorId() автора.
void WriteHistory(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const std::string& actor, const models::Contract& contract);

}  // namespace contracts::storage::contracts
