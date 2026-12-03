#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/sales/settings/update/requests.hpp>
#include <views/api/admin/sales/settings/update/responses.hpp>

namespace sales::views::api::admin::sales::settings::update {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::admin::sales::settings::update
