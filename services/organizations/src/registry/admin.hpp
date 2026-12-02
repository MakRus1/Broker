#pragma once
#include <converters/organizations.hpp>
#include <organizations/sql_queries.hpp>
#include <platform/registry_page.hpp>

namespace organizations::registry_query {
namespace registry = platform::registry;

namespace organization_fields {
using Kind = registry::FieldKind;
// Каталог списка организаций: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 3> kFields{{
    {.Name = "id", .Kind = Kind::Ref, .Column = "o.id", .Identity = true},
    {.Name = "name", .Kind = Kind::Text, .Column = "o.name"},
    {.Name = "enabled", .Kind = Kind::Flag, .Column = "o.enabled"},
}};
}  // namespace organization_fields

namespace member_fields {
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "m.organization_id"};
// Каталог списка участников. Участник определяется текстовым subject.
inline constexpr std::array<registry::RegistryField, 7> kFields{{
    {.Name = "subject", .Kind = Kind::Code, .Column = "m.subject", .Identity = true},
    {.Name = "display_name", .Kind = Kind::Text, .Column = "p.display_name"},
    {.Name = "username", .Kind = Kind::Text, .Column = "m.username"},
    {.Name = "email", .Kind = Kind::Text, .Column = "m.email"},
    {.Name = "role",
        .Kind = Kind::Code,
        .Column = "m.role",
        .Label = "COALESCE(r.name, m.role)",
        .SortByLabel = true},
    {.Name = "enabled", .Kind = Kind::Flag, .Column = "m.enabled"},
    {.Name = "query",
        .Kind = Kind::Text,
        .Column = "(p.display_name || ' ' || m.username || ' ' || m.email)",
        .Sortable = false},
}};
}  // namespace member_fields

inline registry::QueryBuilder OrganizationFilters(const models::ListOrganizationsRequest& request,
    const std::string_view&, const std::optional<std::string>&) {
    using namespace organization_fields;
    registry::QueryBuilder query{sql::kListOrganizations,
        registry::RegistryOrderBy(kFields, EnumValue(request.sort)), request.descending,
        registry::IdentityOf(kFields)};
    registry::WhereSearch(query, registry::FindField(kFields, "name"), request.query);
    registry::WhereEqual(query, registry::FindField(kFields, "enabled"), request.enabled);
    return query;
}

inline registry::QueryBuilder MemberFilters(const models::ListMembersRequest& request,
    const boost::uuids::uuid& organization, const std::optional<std::string>&) {
    using namespace member_fields;
    registry::QueryBuilder query{sql::kListMembers,
        registry::RegistryOrderBy(kFields, EnumValue(request.sort)), request.descending,
        registry::IdentityOf(kFields)};
    query.WhereEqual(kOrganization, organization);
    registry::WhereSearch(query, registry::FindField(kFields, "query"), request.query);
    registry::WhereEqual(query, registry::FindField(kFields, "enabled"), request.enabled);
    registry::WhereEqual(query, registry::FindField(kFields, "role"), request.role);
    return query;
}

// Область курсора списка организаций.
inline constexpr std::string_view kOrganizationsScope = "organizations";

inline const registry::PageDefinition<models::ListOrganizationsRequest, std::string_view>
    kOrganizations{organization_fields::kFields, &OrganizationFilters};
inline const registry::PageDefinition<models::ListMembersRequest, boost::uuids::uuid> kMembers{
    member_fields::kFields, &MemberFilters};
}  // namespace organizations::registry_query
