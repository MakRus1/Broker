#pragma once
#include <logistics/sql_queries.hpp>
#include <openapi/models.hpp>
#include <platform/registry_page.hpp>
#include <registry/transportation_route.hpp>
#include <userver/storages/postgres/io/date.hpp>

namespace logistics::transportation_registry_query {
using platform::registry::CursorScope;
using platform::registry::SearchPattern;
namespace registry = platform::registry;

namespace registry_fields {

using Kind = registry::FieldKind;

inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "transportations.organization_id"};

inline constexpr std::string_view kIncompleteContainer =
    "(transportations.type = 'container' AND (transportations.container_type_code IS NULL OR "
    "transportations.container_ownership IS NULL))";

// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 10> kFields{{
    {.Name = "id",
        .Kind = Kind::Ref,
        .Column = "transportations.id",
        .Visible = false,
        .Identity = true},
    {.Name = "container_number",
        .Kind = Kind::Text,
        .Column = "COALESCE(transportations.container_number, '')",
        .Natural = true},
    {.Name = "type", .Kind = Kind::Code, .Column = "transportations.type COLLATE \"C\""},
    {.Name = "container_type",
        .Kind = Kind::Code,
        .Column = "COALESCE(transportations.container_type_code, '') COLLATE \"C\""},
    {.Name = "container_ownership",
        .Kind = Kind::Code,
        .Column = "COALESCE(transportations.container_ownership, '') COLLATE \"C\""},
    {.Name = "hazardous", .Kind = Kind::Flag, .Column = "transportations.hazardous"},
    {.Name = "shipment_id",
        .Kind = Kind::Ref,
        .Column = "transportations.shipment_id",
        .Lookup = "shipments",
        .Sortable = false},
    {.Name = "customer_id",
        .Kind = Kind::Ref,
        .Column = "shipment.customer_id",
        .Lookup = "counterparties",
        .Sortable = false},
    {.Name = "item_id",
        .Kind = Kind::Ref,
        .Column = "transportations.item_id",
        .Sortable = false,
        .Visible = false},
    {.Name = "incomplete_container",
        .Kind = Kind::Flag,
        .Column = kIncompleteContainer,
        .Sortable = false,
        .Visible = false},
}};
}  // namespace registry_fields

// Общие условия страницы и списка вариантов: организация и применённые фильтры.
inline registry::QueryBuilder BuildRegistryFilters(
    const models::ListTransportationsRequest& request, const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    using namespace registry_fields;
    registry::QueryBuilder query{sql::kListTransportations,
        registry::RegistryOrderBy(kFields, request.sort), request.descending,
        route_registry::kIdentity};
    query.WhereEqual(kOrganization, organization);
    registry::ApplyFilters(query, kFields, request.filters, exclude);
    if (exclude.has_value() && exclude.value() == "customer_id")
        query.WhereEmpty(
            registry::Field<boost::uuids::uuid>{"customer_id", "shipment.customer_id"}, false);
    route_registry::ApplyGroups(query, request.route_filters);
    return query;
}

inline const registry::PageDefinition kRegistry{registry_fields::kFields, &BuildRegistryFilters};

inline const auto& ValuesRegistry() {
    static const auto values =
        route_registry::ValuesQuery(route_registry::kTransportations, "{facet_join}");
    static const registry::Definition definition{kRegistry.Fields, values, kRegistry.Filters};
    return definition;
}

}  // namespace logistics::transportation_registry_query
