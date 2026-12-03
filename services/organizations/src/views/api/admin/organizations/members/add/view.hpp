#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/organizations/members/add/requests.hpp>
#include <views/api/admin/organizations/members/add/responses.hpp>

namespace organizations::views::api::admin::organizations::members::add {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::admin::organizations::members::add
