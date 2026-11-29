#pragma once
#include <boost/uuid/uuid.hpp>
#include <openapi/models.hpp>
#include <platform/auth/identity.hpp>
#include <userver/storages/postgres/transaction.hpp>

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
}  // namespace finance::storage::history
