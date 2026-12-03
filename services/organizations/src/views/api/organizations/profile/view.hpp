#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/profile/requests.hpp>
#include <views/api/organizations/profile/responses.hpp>

namespace organizations::views::api::organizations::profile {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::profile
