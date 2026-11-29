#pragma once
#include <boost/uuid/uuid.hpp>
#include <converters/finance_settings.hpp>
#include <finance/sql_queries.hpp>
#include <optional>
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

// Сохраняет настройки при неизменной редакции; nullopt, если редакция изменилась.
inline std::optional<models::FinanceSettings> Save(
    const pg::ClusterPtr& cluster, const models::UpdateFinanceSettingsRequest& body) {
    const auto rows = cluster->Execute(pg::ClusterHostType::kMaster, sql::kSaveFinanceSettings,
        body.organization_id, body.reporting_currency, body.expected_revision,
        body.outgoing_number_template, body.incoming_number_template, body.reset_numbers_yearly);
    if (rows.IsEmpty())
        return std::nullopt;
    return converters::ToFinanceSettings(rows);
}
}  // namespace finance::storage::settings
