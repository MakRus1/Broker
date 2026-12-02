#include <finance/sql_queries.hpp>
#include <storage/settlements.hpp>
#include <userver/storages/postgres/io/date.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::settlements {
std::vector<models::ReconciliationRow> Reconciliation(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::ReconciliationRequest& request) {
    return cluster
        ->Execute(pg::ClusterHostType::kSlave, sql::kCounterpartyReconciliation, organization,
            request.counterparty_id, request.own_company_id, request.contract_id, request.currency,
            request.date_from, request.date_to)
        .AsContainer<std::vector<models::ReconciliationRow>>(pg::kRowTag);
}

std::vector<models::SettlementTotalRow> Balances(const pg::ClusterPtr& cluster,
    const boost::uuids::uuid& organization, const models::CounterpartySettlementsRequest& request) {
    return cluster
        ->Execute(pg::ClusterHostType::kSlave, sql::kCounterpartySettlements, organization,
            request.counterparty_id, request.own_company_id, request.contract_id, request.currency)
        .AsContainer<std::vector<models::SettlementTotalRow>>(pg::kRowTag);
}
}  // namespace finance::storage::settlements
