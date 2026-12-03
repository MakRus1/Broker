#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/sales/settings/get/requests.hpp>
#include <views/api/admin/sales/settings/get/responses.hpp>

namespace sales::views::api::admin::sales::settings::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::admin::sales::settings::get
