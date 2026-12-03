#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/exchange_rates/get/requests.hpp>
#include <views/api/v1/exchange_rates/get/responses.hpp>

namespace finance::views::api::v1::exchange_rates::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::exchange_rates::get
