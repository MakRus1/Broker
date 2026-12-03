#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/administration/check/requests.hpp>
#include <views/api/organizations/administration/check/responses.hpp>

namespace organizations::views::api::organizations::administration::check {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::administration::check
