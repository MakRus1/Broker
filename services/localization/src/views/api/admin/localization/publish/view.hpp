#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/localization/publish/requests.hpp>
#include <views/api/admin/localization/publish/responses.hpp>

namespace localization::views::api::admin::localization::publish {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace localization::views::api::admin::localization::publish
