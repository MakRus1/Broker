#include <components/members.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/profile/view.hpp>

namespace organizations::views::api::organizations::profile {
Response View::Handle(Request&&, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    return Response200{.display_name = deps.members->FindProfileDisplayName(identity)};
}
}  // namespace organizations::views::api::organizations::profile
