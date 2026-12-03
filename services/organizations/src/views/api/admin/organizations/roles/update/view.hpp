#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/organizations/roles/update/requests.hpp>
#include <views/api/admin/organizations/roles/update/responses.hpp>

namespace organizations::views::api::admin::organizations::roles::update {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::admin::organizations::roles::update
