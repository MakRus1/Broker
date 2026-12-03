#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/organizations/members/update_profile/requests.hpp>
#include <views/api/admin/organizations/members/update_profile/responses.hpp>

namespace organizations::views::api::admin::organizations::members::update_profile {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::admin::organizations::members::update_profile
