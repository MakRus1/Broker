#pragma once
#include <boost/uuid/uuid.hpp>
#include <models/reconciliation_row.hpp>
#include <models/settlement_total_row.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <vector>

// Взаиморасчёты с контрагентом. Каждый отчёт — один запрос, то есть один снимок данных.
namespace finance::storage::settlements {
namespace pg = userver::storages::postgres;

// Строки акта сверки и итоги по валютам.
std::vector<models::ReconciliationRow> Reconciliation(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ReconciliationRequest& request);
// Остатки по счетам и нераспределённым платежам.
std::vector<models::SettlementTotalRow> Balances(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::CounterpartySettlementsRequest& request);
}  // namespace finance::storage::settlements
