#pragma once
#include <converters/invoice.hpp>
#include <finance/sql_queries.hpp>
#include <models/invoice_registry_row.hpp>
#include <models/pg/invoice_raw.hpp>
#include <platform/registry.hpp>
#include <platform/registry_page.hpp>

namespace finance::registry_query::invoices {
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

namespace registry_fields {

// Поля SQL и каталог API определяются здесь; общий конструктор добавляет фильтры и курсор.
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "organization_id", "UUID"};
inline constexpr registry::Field<std::string> kDirection{"direction", "direction"};
// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 15> kFields{{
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
    {.Name = "invoice_date", .Kind = Kind::Date, .Column = "invoice_date"},
    {.Name = "due_date",
        .Kind = Kind::Date,
        .Column = "due_date",
        .Sort = "COALESCE(due_date, DATE '9999-12-31')"},
    {.Name = "contract_id",
        .Kind = Kind::Ref,
        .Column = "contract_id",
        .Sortable = false,
        .Visible = false},
    {.Name = "currency", .Kind = Kind::Code, .Column = "currency"},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "archived"},
    {.Name = "total_minor",
        .Kind = Kind::Number,
        .Column = "invoice.total_minor",
        .Visible = false},
    {.Name = "paid_minor",
        .Kind = Kind::Number,
        .Column = "payment_total.paid_minor",
        .Visible = false},
    {.Name = "outstanding_minor",
        .Kind = Kind::Number,
        .Column = "settlement.outstanding_minor",
        .Visible = false},
    {.Name = "payment_status",
        .Kind = Kind::Code,
        .Column = "settlement.payment_status",
        .Label = "CASE settlement.payment_status WHEN 'paid' THEN 'Оплачен' WHEN 'partial' THEN "
                 "'Частично оплачен' ELSE 'Не оплачен' END"},
    {.Name = "overdue_days",
        .Kind = Kind::Number,
        .Column = "settlement.overdue_days",
        .PgType = "INTEGER",
        .Visible = false},
    {.Name = "overdue",
        .Kind = Kind::Flag,
        .Column = "(settlement.overdue_days > 0)",
        .Sortable = false},
}};
}  // namespace registry_fields

// Общие условия страницы и списка вариантов: организация и применённые фильтры.
inline registry::QueryBuilder BuildRegistryFilters(const models::ListInvoicesRequest& request,
    const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    using namespace registry_fields;
    registry::QueryBuilder query{
        sql::kListInvoices, registry::RegistryOrderBy(kFields, request.sort), request.descending};
    query.WhereEqual(kOrganization, organization);
    query.WhereEqual(kDirection, models::EnumValue(request.direction));
    registry::ApplyFilters(query, kFields, request.filters, exclude);
    return query;
}

inline const registry::Definition kRegistry{
    registry_fields::kFields, sql::kInvoiceRegistryFilterValues, &BuildRegistryFilters};

}  // namespace finance::registry_query::invoices
