#include <components/roles.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/admin/organizations/roles/list/view.hpp>

namespace organizations::views::api::admin::organizations::roles::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.roles->ListRoles(request.body, identity);

    return Response200{
        .items = std::move(result.items), .permissions = std::move(result.permissions)};
}
}  // namespace organizations::views::api::admin::organizations::roles::list
