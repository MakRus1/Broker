#pragma once
#include <converters/service_charge.hpp>
#include <finance/sql_queries.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <models/service_charge_registry_row.hpp>
#include <platform/registry.hpp>
#include <platform/registry_page.hpp>

namespace finance::registry_query::service_charges {
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

namespace fields {
using Date = userver::utils::datetime::Date;
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "charge.organization_id", "UUID"};
// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 13> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "charge.id", .Visible = false, .Identity = true},
    {.Name = "label_name", .Kind = Kind::Text, .Column = "charge.label_name", .Natural = true},
    {.Name = "counterparty_id",
        .Kind = Kind::Ref,
        .Column = "charge.counterparty_id",
        .Label = "charge.counterparty_name",
        .Sortable = false},
    {.Name = "direction",
        .Kind = Kind::Code,
        .Column = "charge.direction",
        .Label = "CASE charge.direction WHEN 'income' THEN 'Доход' ELSE 'Расход' END"},
    {.Name = "service_date", .Kind = Kind::Date, .Column = "charge.service_date"},
    {.Name = "currency", .Kind = Kind::Code, .Column = "charge.currency"},
    {.Name = "invoice_number",
        .Kind = Kind::Text,
        .Column = "COALESCE(invoice_number, '')",
        .Natural = true},
    {.Name = "shipment_id",
        .Kind = Kind::Ref,
        .Column = "charge.shipment_id",
        .Lookup = "shipments",
        .Sortable = false},
    {.Name = "transportation_id",
        .Kind = Kind::Ref,
        .Column = "charge.transportation_id",
        .Lookup = "transportations",
        .Sortable = false},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "charge.archived"},
    {.Name = "net_minor", .Kind = Kind::Number, .Column = "charge.net_minor", .Visible = false},
    {.Name = "vat_minor", .Kind = Kind::Number, .Column = "charge.vat_minor", .Visible = false},
    {.Name = "total_minor", .Kind = Kind::Number, .Column = "charge.total_minor", .Visible = false},
}};
}  // namespace fields

inline registry::QueryBuilder BuildRegistryFilters(
    const models::ServiceChargeRegistryRequest& request, const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    registry::QueryBuilder query{sql::kServiceChargeRegistry,
        registry::RegistryOrderBy(fields::kFields, request.sort), request.descending,
        registry::IdentityOf(fields::kFields)};
    query.WhereEqual(fields::kOrganization, organization);
    registry::ApplyFilters(query, fields::kFields, request.filters, exclude);
    return query;
}

inline const registry::Definition kRegistry{
    fields::kFields, sql::kServiceChargeRegistryFilterValues, &BuildRegistryFilters};
}  // namespace finance::registry_query::service_charges
