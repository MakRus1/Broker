#pragma once
#include <boost/uuid/uuid.hpp>
#include <components/inherited_route.hpp>
#include <converters/transportations.hpp>
#include <logistics/sql_queries.hpp>
#include <models/shipment_context.hpp>
#include <platform/handler_error.hpp>
#include <set>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <userver/storages/postgres/transaction.hpp>
#include <vector>

// Участки маршрута поставки, по которым у перевозок есть свои данные. Изменение маршрута
// поставки и запись данных перевозки по участкам сериализуются блокировкой строки поставки.
namespace logistics::storage::route_usage {
namespace pg = userver::storages::postgres;

// Участки поставки с данными перевозок; вызывается под блокировкой поставки FOR UPDATE.
inline std::set<boost::uuids::uuid> FindUsedSegments(pg::Transaction& transaction,
    const boost::uuids::uuid& organization, const boost::uuids::uuid& shipment) {
    const auto rows = transaction.Execute(sql::kRouteUsage, organization, shipment)
                          .AsContainer<std::vector<userver::formats::json::Value>>();
    std::set<boost::uuids::uuid> result;
    for (const auto& segment : converters::Convert(rows))
        if (route_rules::HasRouteData(segment))
            result.insert(segment.id);
    return result;
}

// Перевозка пишет данные по участкам маршрута, прочитанного до транзакции. Разделяемая
// блокировка ждёт параллельного изменения поставки, редакция показывает, что маршрут
// с тех пор не менялся.
inline void LockShipmentRoute(pg::Transaction& transaction, const boost::uuids::uuid& organization,
    const models::ShipmentContext& source) {
    const auto rows = transaction.Execute(sql::kShareShipment, organization, source.shipment_id);
    if (rows.IsEmpty())
        throw platform::ApiError<404>{"shipment_not_found", "Поставка не найдена"};
    if (rows.AsSingleRow<std::int64_t>() != source.revision)
        throw platform::ApiError<409>{"shipment_revision_conflict",
            "Поставка изменилась. Обновите перевозку и повторите сохранение"};
}
}  // namespace logistics::storage::route_usage
