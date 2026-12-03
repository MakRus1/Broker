#include <components/access.hpp>
#include <domain/access.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/admin/platform_access/update/view.hpp>

namespace organizations::views::api::admin::platform_access::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    domain::RequirePlatformAdmin(identity);

    auto result = deps.access->UpdatePlatformAccess(request.body, identity);

    return Response200{.access = std::move(result.access), .catalog = std::move(result.catalog)};
}
}  // namespace organizations::views::api::admin::platform_access::update
