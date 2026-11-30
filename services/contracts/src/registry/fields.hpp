#pragma once
#include <array>
#include <platform/registry_filters.hpp>

namespace contracts {
namespace registry = platform::registry;

namespace registry_fields {

// Поля SQL и каталог API определяются здесь; общий конструктор добавляет фильтры и курсор.
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "organization_id"};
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
    {.Name = "contract_date", .Kind = Kind::Date, .Column = "contract_date"},
    {.Name = "valid_until",
        .Kind = Kind::Date,
        .Column = "valid_until",
        .Sort = "COALESCE(valid_until, DATE '9999-12-31')"},
    {.Name = "currency", .Kind = Kind::Code, .Column = "currency"},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "archived"},
    {.Name = "payment_delay_days", .Kind = Kind::Number, .Column = "payment_delay_days"},
}};
}  // namespace registry_fields

}  // namespace contracts
