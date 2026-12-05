#pragma once
#include <clients/organizations/client.hpp>
#include <platform/auth/organization_admin.hpp>
#include <platform/handler_error.hpp>

namespace logistics::clients::organizations {
// Право управления организацией; нет права — 403 forbidden, организации нет — 404 not_found.
inline void RequireOrganizationAdministrator(const Client& organizations,
    const platform::auth::Caller& caller, const boost::uuids::uuid& organization) try {
    platform::auth::RequireOrganizationAdministrator(organizations, caller, organization);
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"forbidden", "Нет права управления организацией"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{"not_found", "Организация не найдена"};
}
}  // namespace logistics::clients::organizations
