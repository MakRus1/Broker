#include <components/access.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/organizations/access/view.hpp>

namespace organizations::views::api::organizations::access {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.access->ResolveOrganizationAccess(request.body, identity);

    return Response200{.organization_id = std::move(result.organization_id),
        .permissions = std::move(result.permissions)};
}
}  // namespace organizations::views::api::organizations::access
