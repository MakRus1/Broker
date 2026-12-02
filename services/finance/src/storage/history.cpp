#include <finance/sql_queries.hpp>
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

}  // namespace finance::storage::history
