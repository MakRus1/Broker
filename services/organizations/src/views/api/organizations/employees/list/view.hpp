#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/employees/list/requests.hpp>
#include <views/api/organizations/employees/list/responses.hpp>

namespace organizations::views::api::organizations::employees::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::employees::list
