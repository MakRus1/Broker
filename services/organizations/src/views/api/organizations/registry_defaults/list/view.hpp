#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/registry_defaults/list/requests.hpp>
#include <views/api/organizations/registry_defaults/list/responses.hpp>

namespace organizations::views::api::organizations::registry_defaults::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::registry_defaults::list
