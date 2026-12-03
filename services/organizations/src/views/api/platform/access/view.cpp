#include <components/access.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/platform/access/view.hpp>

namespace organizations::views::api::platform::access {
Response View::Handle(Request&& request, const ::platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.access->ResolvePlatformAccess(request.body, identity);

    return Response200{
        .permissions = std::move(result.permissions), .revision = std::move(result.revision)};
}
}  // namespace organizations::views::api::platform::access
