#include <finance/sql_queries.hpp>
#include <models/invoice_name_row.hpp>
#include <storage/history.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/io/chrono.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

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

bool Exists(pg::Transaction& transaction, models::FinancialHistorySource source,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    using Source = models::FinancialHistorySource;
    const auto& query = source == Source::ServiceCharge ? sql::kGetServiceCharge
        : source == Source::Invoice                     ? sql::kGetInvoice
                                                        : sql::kGetPayment;
    return !transaction.Execute(query, organization, id).IsEmpty();
}

std::vector<models::FinancialHistoryRow> List(pg::Transaction& transaction,
    models::FinancialHistorySource source, const boost::uuids::uuid& organization,
    const models::FinancialHistoryRequest& request, bool include_related) {
    using Source = models::FinancialHistorySource;
    std::optional<pg::TimePointTz> before_time;
    std::optional<std::string> before_source;
    std::optional<boost::uuids::uuid> before_id;
    std::optional<std::int64_t> before_revision;
    if (request.before.has_value()) {
        const auto& before = request.before.value();
        before_time = pg::TimePointTz{before.occurred_at};
        before_source = models::EnumValue(before.source);
        before_id = before.entity_id;
        before_revision = before.revision;
    }
    const auto& query = source == Source::ServiceCharge ? sql::kListServiceChargeHistory
        : source == Source::Invoice                     ? sql::kListInvoiceHistory
                                                        : sql::kListPaymentHistory;
    return transaction
        .Execute(query, organization, request.id, before_time, before_source, before_id,
            before_revision, request.limit + 1, include_related)
        .AsContainer<std::vector<models::FinancialHistoryRow>>(pg::kRowTag);
}

std::map<boost::uuids::uuid, std::string> InvoiceNumbers(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::set<boost::uuids::uuid>& invoice_ids) {
    std::map<boost::uuids::uuid, std::string> result;
    if (invoice_ids.empty())
        return result;
    const auto rows = transaction.Execute(sql::kHistoryInvoiceNames, organization,
        std::vector<boost::uuids::uuid>{invoice_ids.begin(), invoice_ids.end()});
    for (const auto& row : rows) {
        const auto invoice = row.As<models::InvoiceNameRow>(pg::kRowTag);
        result.emplace(invoice.Id, invoice.Number);
    }
    return result;
}
}  // namespace finance::storage::history
