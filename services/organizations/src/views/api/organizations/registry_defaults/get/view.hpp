#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/registry_defaults/get/requests.hpp>
#include <views/api/organizations/registry_defaults/get/responses.hpp>

namespace organizations::views::api::organizations::registry_defaults::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::registry_defaults::get
