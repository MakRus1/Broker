#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>

// Журнал изменений организаций: организации, сотрудники, роли и настройки реестров.
namespace organizations::audit {
using platform::audit::Entity;

inline constexpr Entity<models::Organization> kOrganization{"organization"};
inline constexpr auto kCreateOrganization = kOrganization.Action("create_organization");
inline constexpr auto kUpdateOrganization = kOrganization.Action("update_organization");

inline constexpr Entity<models::Member> kMember{"member"};
inline constexpr auto kCreateMember = kMember.Action("create_member");
inline constexpr auto kAddMember = kMember.Action("add_member");
inline constexpr auto kUpdateMember = kMember.Action("update_member");
inline constexpr auto kUpdateMemberProfile = kMember.Action("update_member_profile");

inline constexpr Entity<models::OrganizationRole> kRole{"role"};
inline constexpr auto kCreateRole = kRole.Action("create_role");
inline constexpr auto kUpdateRole = kRole.Action("update_role");
// Фоновая очистка убрала из роли права, удалённые из каталога.
inline constexpr auto kRemoveDeletedPermissions = kRole.Action("remove_deleted_permissions");
// Синхронизация каталога выдала роли новое право вместо переименованного.
inline constexpr auto kReplacePermissions = kRole.Action("replace_permissions");

inline constexpr Entity<models::RegistryDefault> kRegistryDefault{"registry_default"};
inline constexpr auto kUpdateRegistryDefault = kRegistryDefault.Action("update_registry_default");
}  // namespace organizations::audit
