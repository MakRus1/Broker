#include <components/registry_defaults.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/organizations/registry_defaults/save/view.hpp>

namespace organizations::views::api::organizations::registry_defaults::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.registry_defaults->SaveRoleRegistryDefault(request.body, identity);

    return Response200{.item = std::move(result.item)};
}
}  // namespace organizations::views::api::organizations::registry_defaults::save
