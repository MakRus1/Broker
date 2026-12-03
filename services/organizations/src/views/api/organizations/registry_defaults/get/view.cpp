#include <components/registry_defaults.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/organizations/registry_defaults/get/view.hpp>

namespace organizations::views::api::organizations::registry_defaults::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();

    auto result = deps.registry_defaults->GetOwnRegistryDefaults(request.body, identity);

    return Response200{.items = std::move(result.items)};
}
}  // namespace organizations::views::api::organizations::registry_defaults::get
