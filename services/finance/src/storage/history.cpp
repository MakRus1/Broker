#include <finance/sql_queries.hpp>
#include <models/invoice_name_row.hpp>
#include <storage/history.hpp>
#include <userver/storages/postgres/io/chrono.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace finance::storage::history {
bool Exists(pg::Transaction& transaction, models::FinancialHistorySource source,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    using Source = models::FinancialHistorySource;
    const auto& query = source == Source::ServiceCharge ? sql::kGetServiceCharge
        : source == Source::Invoice                     ? sql::kGetInvoice
                                                        : sql::kGetPayment;
    return !transaction.Execute(query, organization, id).IsEmpty();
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
