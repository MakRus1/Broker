#pragma once
#include <openapi/models.hpp>
#include <string_view>

// Действия журнала access_audit. Тип снимка задан в действии, поэтому записать
// в журнал другую модель нельзя.
namespace organizations::audit {
template <typename Snapshot> struct Action {
    std::string_view Name;
};

inline constexpr Action<models::Organization> kOrganizationCreated{"organization.created"};
inline constexpr Action<models::Organization> kOrganizationUpdated{"organization.updated"};
inline constexpr Action<models::Member> kMemberCreated{"member.created"};
inline constexpr Action<models::Member> kMemberAdded{"member.added"};
inline constexpr Action<models::Member> kMemberUpdated{"member.updated"};
inline constexpr Action<models::Member> kMemberProfileUpdated{"member.profile_updated"};
inline constexpr Action<models::OrganizationRole> kRoleCreated{"role.created"};
inline constexpr Action<models::OrganizationRole> kRoleUpdated{"role.updated"};
inline constexpr Action<models::RegistryDefault> kRoleRegistryDefaultUpdated{
    "role.registry_default.updated"};
}  // namespace organizations::audit
