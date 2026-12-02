#pragma once
#include <openapi/models.hpp>
#include <platform/registry_page.hpp>
#include <transport_locations/sql_queries.hpp>
#include <userver/storages/postgres/io/uuid.hpp>

namespace transport_locations::registry_query {
namespace registry = platform::registry;

namespace location_fields {
using Kind = registry::FieldKind;
// Каталог справочника: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 7> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "id", .Identity = true},
    {.Name = "name", .Kind = Kind::Text, .Column = "name"},
    {.Name = "country_code", .Kind = Kind::Code, .Column = "country_code"},
    {.Name = "code", .Kind = Kind::Code, .Column = "COALESCE(code, '') COLLATE \"C\""},
    {.Name = "kind", .Kind = Kind::Code, .Column = "kind", .Sortable = false},
    {.Name = "query",
        .Kind = Kind::Text,
        .Column = "(name || ' ' || COALESCE(code, '') || ' ' || COALESCE(search_terms, ''))",
        .Sortable = false},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "archived", .Sortable = false},
}};
}  // namespace location_fields

inline registry::QueryBuilder LocationFilters(const models::ListLocationsRequest& request,
    const std::string_view&, const std::optional<std::string>&) {
    using namespace location_fields;
    registry::QueryBuilder query{sql::kListRouteLocations,
        registry::RegistryOrderBy(kFields, EnumValue(request.sort)), request.descending,
        registry::IdentityOf(kFields)};
    registry::WhereEqual(query, registry::FindField(kFields, "archived"), std::optional{false});
    registry::WhereEqual(query, registry::FindField(kFields, "kind"),
        std::optional{std::string{models::EnumValue(request.kind)}});
    registry::WhereSearch(query, registry::FindField(kFields, "query"), request.query);
    registry::WhereEqual(query, registry::FindField(kFields, "country_code"), request.country_code);
    return query;
}

inline constexpr std::string_view kLocationsScope = "route_locations";
inline const registry::PageDefinition<models::ListLocationsRequest, std::string_view> kLocations{
    location_fields::kFields, &LocationFilters};
}  // namespace transport_locations::registry_query
