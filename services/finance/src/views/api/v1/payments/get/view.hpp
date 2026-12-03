#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/payments/get/requests.hpp>
#include <views/api/v1/payments/get/responses.hpp>

namespace finance::views::api::v1::payments::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::payments::get
