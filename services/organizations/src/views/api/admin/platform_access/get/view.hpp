#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/platform_access/get/requests.hpp>
#include <views/api/admin/platform_access/get/responses.hpp>

namespace organizations::views::api::admin::platform_access::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::admin::platform_access::get
