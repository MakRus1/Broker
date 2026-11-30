#pragma once
#include <boost/uuid/uuid.hpp>
#include <map>
#include <openapi/models.hpp>
#include <set>
#include <string>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// Справочные запросы истории финансовых документов; сама история — в change_log (libs/audit).
namespace finance::storage::history {
namespace pg = userver::storages::postgres;

// Документ, историю которого читают, есть в организации.
bool Exists(pg::Transaction& transaction, models::FinancialHistorySource source,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);
// Номера счетов по id.
std::map<boost::uuids::uuid, std::string> InvoiceNumbers(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::set<boost::uuids::uuid>& invoice_ids);
}  // namespace finance::storage::history
