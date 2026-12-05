#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportation_actuals/record/requests.hpp>
#include <views/api/v1/transportation_actuals/record/responses.hpp>

namespace logistics::views::api::v1::transportation_actuals::record {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace logistics::views::api::v1::transportation_actuals::record
