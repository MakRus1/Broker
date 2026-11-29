#pragma once
#include <boost/uuid/uuid.hpp>
#include <map>
#include <models/financial_history_row.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <set>
#include <string>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// Журналы редакций финансовых документов. Документ сам знает свой id и редакцию, поэтому
// передаётся целиком; в снимок добавляется имя автора (actor_name).
namespace finance::storage::history {
namespace pg = userver::storages::postgres;

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::FinancialLabel& label);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::ServiceCharge& charge);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::InvoiceDetails& invoice);
void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::PaymentDetails& payment);

// Документ, историю которого читают, есть в организации.
bool Exists(pg::Transaction& transaction, models::FinancialHistorySource source,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id);
// Редакции документа (и связанных документов, если include_related) раньше курсора запроса:
// страница на limit + 1 строку.
std::vector<models::FinancialHistoryRow> List(pg::Transaction& transaction,
    models::FinancialHistorySource source, const boost::uuids::uuid& organization,
    const models::FinancialHistoryRequest& request, bool include_related);
// Номера счетов по id.
std::map<boost::uuids::uuid, std::string> InvoiceNumbers(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::set<boost::uuids::uuid>& invoice_ids);
}  // namespace finance::storage::history
