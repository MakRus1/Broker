#pragma once
#include <models/pg/shipment_route_segment.hpp>
#include <optional>
#include <userver/formats/json/value.hpp>
#include <userver/storages/postgres/io/composite_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>

namespace logistics::models::pg {
// Участок маршрута поставки и исполнение его перевозкой, если оно есть.
struct TransportationRouteSegment {
    ShipmentRouteSegment Segment{};
    std::optional<userver::formats::json::Value> Execution{};
};
}  // namespace logistics::models::pg

namespace userver::storages::postgres::io {

template <> struct CppToUserPg<::logistics::models::pg::TransportationRouteSegment> {
    static constexpr DBTypeName postgres_name = "public.transportation_route_segment_v1";
};

}  // namespace userver::storages::postgres::io
