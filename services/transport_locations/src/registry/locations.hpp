#pragma once
#include <openapi/models.hpp>
#include <platform/registry_filters.hpp>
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

inline registry::BuiltQuery LocationQuery(const models::ListLocationsRequest& request) {
    using namespace location_fields;
    registry::QueryBuilder query{sql::kListRouteLocations,
        registry::RegistryOrderBy(kFields, EnumValue(request.sort)), request.descending,
        registry::IdentityOf(kFields)};
    registry::WhereEqual(query, registry::FindField(kFields, "archived"), std::optional{false});
    registry::WhereEqual(query, registry::FindField(kFields, "kind"),
        std::optional{std::string{models::EnumValue(request.kind)}});
    registry::WhereSearch(query, registry::FindField(kFields, "query"), request.query);
    registry::WhereEqual(query, registry::FindField(kFields, "country_code"), request.country_code);
    query.After(
        request.cursor.has_value() ? std::optional{request.cursor.value().id} : request.after,
        request.cursor.has_value() ? request.cursor.value().value : "");
    return std::move(query).Build(request.limit + 1);
}
}  // namespace transport_locations::registry_query
