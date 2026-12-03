#include <components/access.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/organizations/me/view.hpp>

namespace organizations::views::api::organizations::me {
Response View::Handle(Request&&, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.access->FindMyOrganizations(identity);

    return Response200{.managed_organization_ids = std::move(result.managed_organization_ids),
        .organizations = std::move(result.organizations),
        .platform_admin = std::move(result.platform_admin)};
}
}  // namespace organizations::views::api::organizations::me
