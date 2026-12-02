#pragma once
#include <map>
#include <models/cached_exchange_quote.hpp>
#include <models/cbr_exchange_rates.hpp>
#include <string>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <userver/utils/datetime/date.hpp>
#include <vector>

// Курсы ЦБ, сохранённые по датам запроса.
namespace finance::storage::exchange_rates {
namespace pg = userver::storages::postgres;

// Курсы на эту дату уже загружены.
bool HasDay(const pg::ClusterPtr& cluster, userver::utils::datetime::Date date);
// Сохраняет ответ ЦБ на дату запроса.
void SaveDay(pg::Transaction& transaction, userver::utils::datetime::Date date,
    const models::CbrExchangeRates& rates);
// Котировки валют на дату: валюта → котировка. Неизвестных валют в ответе нет.
std::map<std::string, models::CachedExchangeQuote> Quotes(const pg::ClusterPtr& cluster,
    userver::utils::datetime::Date date, const std::vector<std::string>& currencies);
}  // namespace finance::storage::exchange_rates
