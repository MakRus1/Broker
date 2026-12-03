#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/get/requests.hpp>
#include <views/api/v1/shipments/get/responses.hpp>

namespace shipments::views::api::v1::shipments::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace shipments::views::api::v1::shipments::get
