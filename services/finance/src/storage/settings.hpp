#pragma once
#include <boost/uuid/uuid.hpp>
#include <converters/finance_settings.hpp>
#include <finance/sql_queries.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace finance::storage::settings {
namespace pg = userver::storages::postgres;

// Настройки организации или значения по умолчанию.
inline models::FinanceSettings Find(
    const pg::ClusterPtr& cluster, const boost::uuids::uuid& organization) {
    return converters::ToFinanceSettings(
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetFinanceSettings, organization));
}

inline models::FinanceSettings Find(
    pg::Transaction& transaction, const boost::uuids::uuid& organization) {
    return converters::ToFinanceSettings(
        transaction.Execute(sql::kGetFinanceSettings, organization));
}
}  // namespace finance::storage::settings
