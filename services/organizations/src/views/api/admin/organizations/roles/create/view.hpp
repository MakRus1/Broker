#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/organizations/roles/create/requests.hpp>
#include <views/api/admin/organizations/roles/create/responses.hpp>

namespace organizations::views::api::admin::organizations::roles::create {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::admin::organizations::roles::create
