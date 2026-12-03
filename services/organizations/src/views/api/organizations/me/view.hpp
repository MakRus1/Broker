#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/me/requests.hpp>
#include <views/api/organizations/me/responses.hpp>

namespace organizations::views::api::organizations::me {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::me
