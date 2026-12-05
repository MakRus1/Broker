#pragma once
#include <boost/uuid/uuid.hpp>
#include <boost/uuid/uuid_io.hpp>
#include <cstdint>
#include <optional>
#include <string>
#include <userver/storages/postgres/io/composite_types.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace logistics::models::pg {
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
    userver::formats::json::Value RouteSegments;
    std::optional<std::string> ContainerIsoCode{};
};
}  // namespace logistics::models::pg

namespace userver::storages::postgres::io {

template <> struct CppToUserPg<::logistics::models::pg::TransportationRaw> {
    static constexpr DBTypeName postgres_name = "public.transportation_v1";
};

}  // namespace userver::storages::postgres::io
