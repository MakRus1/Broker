#include <finance/sql_queries.hpp>
#include <storage/exchange_rates.hpp>
#include <userver/storages/postgres/io/array_types.hpp>

namespace finance::storage::exchange_rates {
bool HasDay(const pg::ClusterPtr& cluster, userver::utils::datetime::Date date) {
    return !cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetExchangeDay, date).IsEmpty();
}

void SaveDay(pg::Transaction& transaction, userver::utils::datetime::Date date,
    const models::CbrExchangeRates& rates) {
    std::vector<std::string> codes;
    std::vector<std::int64_t> values, nominals;
    for (const auto& quote : rates.Quotes) {
        codes.push_back(quote.Currency);
        values.push_back(quote.Value);
        nominals.push_back(quote.Nominal);
    }
    transaction.Execute(sql::kCreateExchangeDay, date, rates.EffectiveDate);
    transaction.Execute(sql::kCreateExchangeRates, date, codes, values, nominals);
}

std::map<std::string, models::CachedExchangeQuote> Quotes(const pg::ClusterPtr& cluster,
    userver::utils::datetime::Date date, const std::vector<std::string>& currencies) {
    std::map<std::string, models::CachedExchangeQuote> result;
    const auto rows =
        cluster->Execute(pg::ClusterHostType::kMaster, sql::kGetExchangeRates, date, currencies);
    for (const auto& row : rows) {
        const auto quote = row.As<models::CachedExchangeQuote>(pg::kRowTag);
        result.emplace(quote.Currency, quote);
    }
    return result;
}
}  // namespace finance::storage::exchange_rates
