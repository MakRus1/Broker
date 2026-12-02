#include <finance/sql_queries.hpp>
#include <storage/invoice_prints.hpp>
#include <userver/formats/json/value_builder.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::invoice_prints {
namespace {
models::InvoicePrintData Parse(const userver::formats::json::Value& value) {
    return broker_codegen::ParseJson<models::InvoicePrintData>(value);
}
}  // namespace

std::optional<models::InvoicePrintData> Find(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& invoice_id,
    std::int64_t revision) {
    const auto saved =
        transaction.Execute(sql::kGetInvoicePrintSnapshot, organization, invoice_id, revision)
            .AsOptionalSingleRow<userver::formats::json::Value>();
    if (!saved.has_value())
        return std::nullopt;
    return Parse(*saved);
}

std::optional<std::int64_t> LockRevision(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& invoice_id) {
    return transaction.Execute(sql::kLockInvoicePrintRevision, organization, invoice_id)
        .AsOptionalSingleRow<std::int64_t>();
}

models::InvoicePrintData Save(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::InvoicePrintData& data) {
    const auto saved =
        transaction
            .Execute(sql::kSaveInvoicePrintSnapshot, organization, data.invoice.id,
                data.invoice.revision, userver::formats::json::ValueBuilder(data).ExtractValue())
            .AsOptionalSingleRow<userver::formats::json::Value>();
    if (saved.has_value())
        return Parse(*saved);
    return Find(transaction, organization, data.invoice.id, data.invoice.revision).value();
}
}  // namespace finance::storage::invoice_prints
