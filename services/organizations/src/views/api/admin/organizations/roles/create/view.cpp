#include <components/roles.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/admin/organizations/roles/create/view.hpp>

namespace organizations::views::api::admin::organizations::roles::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.roles->CreateRole(request.body, identity);

    return Response201{.role = std::move(result.role)};
}
}  // namespace organizations::views::api::admin::organizations::roles::create
