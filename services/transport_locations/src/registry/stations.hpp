#pragma once
#include <helpers/database.hpp>
#include <openapi/models.hpp>
#include <platform/registry_query.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace transport_locations::registry_query {
namespace registry = platform::registry;

namespace station_fields {
inline constexpr registry::Field<boost::uuids::uuid> kId{"id", "id", "UUID", true};
inline constexpr registry::Field<std::string> kName{
    "name", "lower(name COLLATE \"und-x-icu\") COLLATE \"C\""};
inline constexpr registry::Field<std::string> kCountry{"country_code", "country_code"};
inline constexpr registry::Field<std::string> kSearch{"query",
    "lower((name || ' ' || coalesce(esr_code, '') || ' ' || coalesce(uic_code, '') || ' ' || "
    "search_terms) COLLATE \"und-x-icu\") COLLATE \"C\""};
inline constexpr registry::Field<bool> kArchived{"archived", "archived", "BOOLEAN"};
inline constexpr registry::Field<std::string> kEsr{"esr_code", "coalesce(esr_code, '')"};
inline constexpr std::array<registry::FieldDefinition, 3> kSorts{kEsr, kName, kCountry};
}  // namespace station_fields

inline registry::BuiltQuery StationQuery(const models::ListStationsRequest& request) {
    using namespace station_fields;
    registry::QueryBuilder query{sql::kListRailwayStations,
        registry::OrderBy(kSorts, EnumValue(request.sort)), request.descending, kId};
    query.WhereEqual(kArchived, false);
    query.WhereContains(kSearch, request.query);
    query.WhereEqual(kCountry, request.country_code);
    query.After(
        request.cursor.has_value() ? std::optional{request.cursor.value().id} : request.after,
        request.cursor.has_value() ? request.cursor.value().value : "");
    return std::move(query).Build(request.limit + 1);
}
}  // namespace transport_locations::registry_query
