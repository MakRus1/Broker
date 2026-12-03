#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/proposals/save/requests.hpp>
#include <views/api/v1/sales/proposals/save/responses.hpp>

namespace sales::views::api::v1::sales::proposals::save {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::v1::sales::proposals::save
