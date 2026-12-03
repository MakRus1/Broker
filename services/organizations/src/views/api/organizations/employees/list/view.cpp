#include <components/access.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/organizations/employees/list/view.hpp>

namespace organizations::views::api::organizations::employees::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.access->ListEmployees(request.body, identity);

    return Response200{.items = std::move(result.items)};
}
}  // namespace organizations::views::api::organizations::employees::list
