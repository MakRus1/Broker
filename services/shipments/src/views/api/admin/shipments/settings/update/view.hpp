#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/shipments/settings/update/requests.hpp>
#include <views/api/admin/shipments/settings/update/responses.hpp>

namespace shipments::views::api::admin::shipments::settings::update {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace shipments::views::api::admin::shipments::settings::update
