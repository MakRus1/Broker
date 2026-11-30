#pragma once
#include <array>
#include <platform/registry_filters.hpp>

namespace counterparties {
namespace registry = platform::registry;

namespace registry_fields {

using Kind = registry::FieldKind;

inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "organization_id", "UUID"};

// Каталог реестра: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 8> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "id", .Visible = false, .Identity = true},
    {.Name = "name", .Kind = Kind::Text, .Column = "name"},
    {.Name = "country_code",
        .Kind = Kind::Code,
        .Column = "COALESCE(country_code, '')",
        .Sort = "lower(COALESCE(country_code, '') COLLATE \"und-x-icu\") COLLATE \"C\""},
    {.Name = "tax_id",
        .Kind = Kind::Code,
        .Column = "COALESCE(tax_id, '') COLLATE \"C\"",
        .Label = "COALESCE(tax_id, '')"},
    {.Name = "archived", .Kind = Kind::Flag, .Column = "archived"},
    {.Name = "own_company", .Kind = Kind::Flag, .Column = "own_company", .Sortable = false},
    {.Name = "roles", .Kind = Kind::Set, .Column = "roles", .Sortable = false},
    {.Name = "search",
        .Kind = Kind::Text,
        .Column = "(name || ' ' || COALESCE(legal_name, '') || ' ' || COALESCE(tax_id, ''))",
        .Sortable = false,
        .Visible = false},
}};

}  // namespace registry_fields

}  // namespace counterparties
