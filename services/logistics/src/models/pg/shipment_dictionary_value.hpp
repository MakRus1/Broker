#pragma once
#include <string>
#include <userver/storages/postgres/io/composite_types.hpp>

namespace logistics::models::pg {
struct ShipmentDictionaryValue {
    std::string Dictionary{};
    std::string Code{};
    std::string Name{};
};
}  // namespace logistics::models::pg

namespace userver::storages::postgres::io {

template <> struct CppToUserPg<::logistics::models::pg::ShipmentDictionaryValue> {
    static constexpr DBTypeName postgres_name = "public.shipment_dictionary_value_v1";
};

}  // namespace userver::storages::postgres::io
