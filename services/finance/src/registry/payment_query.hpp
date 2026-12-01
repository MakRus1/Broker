#pragma once
#include <finance/sql_queries.hpp>
#include <models/payment_registry_row.hpp>
#include <models/pg/payment_raw.hpp>
#include <openapi/models.hpp>
#include <platform/registry.hpp>
#include <platform/registry_page.hpp>

namespace finance::registry_query::payments {
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

namespace registry_fields {

// Поля SQL и каталог API определяются здесь; общий конструктор добавляет фильтры и курсор.
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "organization_id"};
inline constexpr registry::Field<std::string> kKind{"kind", "kind"};
// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 9> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "id", .Visible = false, .Identity = true},
    {.Name = "number", .Kind = Kind::Text, .Column = "number", .Natural = true},
    {.Name = "own_company_id",
        .Kind = Kind::Ref,
        .Column = "own_company_id",
        .Lookup = "counterparties",
        .Sortable = false},
    {.Name = "counterparty_id",
        .Kind = Kind::Ref,
        .Column = "counterparty_id",
        .Lookup = "counterparties",
        .Sortable = false},
    {.Name = "payment_date", .Kind = Kind::Date, .Column = "payment_date"},
    {.Name = "amount_minor",
        .Kind = Kind::Money,
        .Column = "invoice.amount_minor",
        .Scale = 2,
        .CurrencyField = "currency"},
    {.Name = "currency", .Kind = Kind::Code, .Column = "currency"},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "archived"},
    {.Name = "has_unallocated",
        .Kind = Kind::Flag,
        .Column = "(invoice.amount_minor > (SELECT COALESCE(SUM(allocation.amount_minor), 0) "
                  "FROM payment_allocations AS allocation "
                  "WHERE allocation.organization_id = invoice.organization_id "
                  "AND allocation.payment_id = invoice.id))",
        .Sortable = false,
        .Visible = false},
}};
}  // namespace registry_fields

// Общие условия страницы и списка вариантов: организация и применённые фильтры.
inline registry::QueryBuilder BuildRegistryFilters(const models::ListPaymentsRequest& request,
    const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    using namespace registry_fields;
    registry::QueryBuilder query{
        sql::kListPayments, registry::RegistryOrderBy(kFields, request.sort), request.descending};
    query.WhereEqual(kOrganization, organization);
    query.WhereEqual(kKind, models::EnumValue(request.kind.value_or(models::PaymentKind::Receipt)));
    registry::ApplyFilters(query, kFields, request.filters, exclude);
    return query;
}

inline const registry::Definition kRegistry{
    registry_fields::kFields, sql::kPaymentRegistryFilterValues, &BuildRegistryFilters};

}  // namespace finance::registry_query::payments
