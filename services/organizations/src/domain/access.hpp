#pragma once
#include <algorithm>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <string>
#include <vector>

namespace organizations::domain {
inline bool IsPlatformAdmin(const platform::auth::Identity& identity) {
    return identity.Permissions.contains("platform.admin");
}

inline void RequirePlatformAdmin(const platform::auth::Identity& identity) {
    if (!IsPlatformAdmin(identity))
        throw platform::ApiError<403>{
            "platform_admin_required", "Нужны права администратора платформы"};
}

inline bool ManagesOrganization(const std::vector<std::string>& permissions) {
    return std::find(permissions.begin(), permissions.end(), "organizations.manage") !=
        permissions.end();
}

// permissions — права роли сотрудника в организации, см. storage::GetAdministratorPermissions.
inline void RequireAdministrator(
    const platform::auth::Identity& identity, const std::vector<std::string>& permissions) {
    if (IsPlatformAdmin(identity))
        return;
    if (!ManagesOrganization(permissions))
        throw platform::ApiError<403>{"organization_admin_required",
            "Нужны права управления сотрудниками и ролями организации"};
}
}  // namespace organizations::domain
