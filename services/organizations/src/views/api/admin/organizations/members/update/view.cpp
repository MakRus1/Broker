#include <components/members.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/admin/organizations/members/update/view.hpp>

namespace organizations::views::api::admin::organizations::members::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.members->UpdateMemberAccess(request.body, identity);

    return Response200{.member = std::move(result.member)};
}
}  // namespace organizations::views::api::admin::organizations::members::update
