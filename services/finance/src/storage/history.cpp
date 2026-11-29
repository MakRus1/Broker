#include <finance/sql_queries.hpp>
#include <storage/history.hpp>
#include <userver/formats/json/value_builder.hpp>

namespace finance::storage::history {
namespace {
void Insert(pg::Transaction& transaction, const pg::Query& query,
    const boost::uuids::uuid& organization, const platform::auth::Identity& author,
    const boost::uuids::uuid& id, std::int64_t revision, const auto& document) {
    userver::formats::json::ValueBuilder snapshot(document);
    snapshot["actor_name"] = author.DisplayName;
    transaction.Execute(
        query, organization, id, revision, author.ActorId(), snapshot.ExtractValue());
}
}  // namespace

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::FinancialLabel& label) {
    Insert(transaction, sql::kWriteFinancialLabelHistory, organization, author, label.id,
        label.revision, label);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::ServiceCharge& charge) {
    Insert(transaction, sql::kWriteServiceChargeHistory, organization, author, charge.id,
        charge.revision, charge);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::InvoiceDetails& invoice) {
    Insert(transaction, sql::kWriteInvoiceHistory, organization, author, invoice.invoice.id,
        invoice.invoice.revision, invoice);
}

void Write(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const platform::auth::Identity& author, const models::PaymentDetails& payment) {
    Insert(transaction, sql::kWritePaymentHistory, organization, author, payment.payment.id,
        payment.payment.revision, payment);
}
}  // namespace finance::storage::history
