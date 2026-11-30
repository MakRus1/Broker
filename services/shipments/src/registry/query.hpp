#pragma once
#include <openapi/models.hpp>
#include <platform/registry_page.hpp>
#include <registry/route.hpp>
#include <shipments/sql_queries.hpp>
#include <userver/storages/postgres/io/date.hpp>

namespace shipments::registry_query {
namespace registry = platform::registry;

namespace registry_fields {

using Kind = registry::FieldKind;

inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "shipments.organization_id", "UUID"};

// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 6> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "shipments.id", .Visible = false, .Identity = true},
    {.Name = "number", .Kind = Kind::Text, .Column = "shipments.number", .Natural = true},
    {.Name = "cargo_description",
        .Kind = Kind::Text,
        .Column = "COALESCE(shipments.cargo_description, '')"},
    {.Name = "customer_id",
        .Kind = Kind::Ref,
        .Column = "shipments.customer_id",
        .Lookup = "counterparties",
        .Sortable = false},
    {.Name = "status",
        .Kind = Kind::Code,
        .Column = "shipments.status",
        .Sort = "lower(shipments.status COLLATE \"und-x-icu\") COLLATE \"C\""},
    {.Name = "shipment_date", .Kind = Kind::Date, .Column = "shipments.shipment_date"},
}};
}  // namespace registry_fields

// Общие условия страницы и списка вариантов: организация и применённые фильтры.
inline registry::QueryBuilder BuildRegistryFilters(const models::ListShipmentsRequest& request,
    const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    const auto order = registry::RegistryOrderBy(registry_fields::kFields, request.sort);
    registry::QueryBuilder query{sql::kListShipments, order, request.descending};
    query.WhereEqual(registry_fields::kOrganization, organization);
    registry::ApplyFilters(query, registry_fields::kFields, request.filters, exclude);
    route_registry::ApplyGroups(query, request.route_filters);
    return query;
}

inline const registry::Definition kRegistry{
    registry_fields::kFields, sql::kRegistryFilterValues, &BuildRegistryFilters};

}  // namespace shipments::registry_query
