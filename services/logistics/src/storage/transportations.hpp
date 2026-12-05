#pragma once
#include <boost/uuid/uuid.hpp>
#include <converters/transportations.hpp>
#include <logistics/sql_queries.hpp>
#include <models/pg/transportation_raw.hpp>
#include <openapi/models.hpp>
#include <platform/handler_error.hpp>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// Перевозки в том виде, в котором их отдаёт API: с маршрутом и условиями поставки.
namespace logistics::storage::transportations {
namespace pg = userver::storages::postgres;

inline std::vector<models::Transportation> Load(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const std::vector<boost::uuids::uuid>& ids) {
    return converters::Convert(transaction.Execute(sql::kGetTransportations, organization, ids)
                                   .AsContainer<std::vector<models::pg::TransportationRaw>>());
}

inline models::Transportation Load(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& id) {
    auto rows = Load(transaction, organization, std::vector<boost::uuids::uuid>{id});
    if (rows.empty())
        throw platform::ApiError<404>{"not_found", "Перевозка не найдена"};
    return std::move(rows.front());
}
}  // namespace logistics::storage::transportations
