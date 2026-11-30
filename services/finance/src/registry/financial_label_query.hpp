#pragma once
#include <finance/sql_queries.hpp>
#include <openapi/models.hpp>
#include <platform/registry_page.hpp>
#include <userver/storages/postgres/io/date.hpp>

namespace finance::registry_query::labels {
namespace pg = userver::storages::postgres;
namespace registry = platform::registry;

namespace registry_fields {

// SQL-поля и подписи каталога финансовых меток.
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "organization_id"};
inline constexpr std::string_view kDirectionLabel =
    R"(CASE direction WHEN 'income' THEN 'Доход' WHEN 'expense' THEN 'Расход' ELSE 'Доход и расход' END)";
inline constexpr std::string_view kUnitLabel =
    R"(CASE unit WHEN 'container' THEN 'Контейнер' WHEN 'transportation' THEN 'Перевозка' WHEN 'ton' THEN 'Тонна' WHEN 'day' THEN 'Сутки' ELSE 'Штука' END)";
// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 8> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "id", .Visible = false, .Identity = true},
    {.Name = "name", .Kind = Kind::Text, .Column = "name"},
    {.Name = "direction",
        .Kind = Kind::Code,
        .Column = "direction",
        .Label = kDirectionLabel,
        .SortByLabel = true},
    {.Name = "unit",
        .Kind = Kind::Code,
        .Column = "unit",
        .Label = kUnitLabel,
        .SortByLabel = true},
    {.Name = "currency", .Kind = Kind::Code, .Column = "currency"},
    {.Name = "vat_mode",
        .Kind = Kind::Code,
        .Column = "vat_mode",
        .Label = "CASE vat_mode WHEN 'exempt' THEN 'Без НДС' ELSE 'Ставка НДС' END"},
    {.Name = "vat_rate_basis_points",
        .Kind = Kind::Number,
        .Column = "vat_rate_basis_points",
        .Scale = 2},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "archived"},
}};
}  // namespace registry_fields

// Общие условия страницы и списка вариантов: организация и применённые фильтры.
inline registry::QueryBuilder BuildRegistryFilters(
    const models::ListFinancialLabelsRequest& request, const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    using namespace registry_fields;
    registry::QueryBuilder query{sql::kListFinancialLabels,
        registry::RegistryOrderBy(kFields, request.sort), request.descending};
    query.WhereEqual(kOrganization, organization);
    registry::ApplyFilters(query, kFields, request.filters, exclude);
    return query;
}

inline const registry::Definition kRegistry{
    registry_fields::kFields, sql::kRegistryFilterValues, &BuildRegistryFilters};

}  // namespace finance::registry_query::labels
