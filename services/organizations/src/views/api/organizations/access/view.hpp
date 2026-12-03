#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/access/requests.hpp>
#include <views/api/organizations/access/responses.hpp>

namespace organizations::views::api::organizations::access {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::access
