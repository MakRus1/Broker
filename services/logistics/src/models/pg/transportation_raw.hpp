#pragma once
#include <boost/uuid/uuid.hpp>
#include <boost/uuid/uuid_io.hpp>
#include <cstdint>
#include <models/pg/transportation_route_segment.hpp>
#include <optional>
#include <string>
#include <userver/storages/postgres/io/array_types.hpp>
#include <userver/storages/postgres/io/composite_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>
#include <vector>

namespace logistics::models::pg {
// Перевозка с маршрутом и условиями перевозки поставки.
struct TransportationRaw {
    boost::uuids::uuid Id{};
    std::int64_t Revision{};
    boost::uuids::uuid ShipmentId{};
    std::optional<boost::uuids::uuid> ItemId{};
    std::optional<std::string> ContainerType{};
    std::optional<std::string> Ownership{};
    std::optional<std::string> ContainerNumber{};
    std::string Type{};
    bool Hazardous{};
    std::optional<std::string> ContainerIsoCode{};
    std::optional<std::string> Incoterms{};
    std::optional<std::string> CarriageTerms{};
    std::optional<std::string> Loading{};
    std::vector<TransportationRouteSegment> RouteSegments{};
};
}  // namespace logistics::models::pg

namespace userver::storages::postgres::io {

template <> struct CppToUserPg<::logistics::models::pg::TransportationRaw> {
    static constexpr DBTypeName postgres_name = "public.transportation_v1";
};

}  // namespace userver::storages::postgres::io
