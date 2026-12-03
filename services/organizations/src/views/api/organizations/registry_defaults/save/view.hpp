#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/registry_defaults/save/requests.hpp>
#include <views/api/organizations/registry_defaults/save/responses.hpp>

namespace organizations::views::api::organizations::registry_defaults::save {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::registry_defaults::save
