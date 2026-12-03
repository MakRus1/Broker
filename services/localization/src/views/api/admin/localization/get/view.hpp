#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/localization/get/requests.hpp>
#include <views/api/admin/localization/get/responses.hpp>

namespace localization::views::api::admin::localization::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace localization::views::api::admin::localization::get
