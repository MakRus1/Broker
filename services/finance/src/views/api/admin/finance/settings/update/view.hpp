#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/finance/settings/update/requests.hpp>
#include <views/api/admin/finance/settings/update/responses.hpp>

namespace finance::views::api::admin::finance::settings::update {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::admin::finance::settings::update
