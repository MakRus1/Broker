#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipment_items/add/requests.hpp>
#include <views/api/v1/shipment_items/add/responses.hpp>

namespace logistics::views::api::v1::shipment_items::add {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace logistics::views::api::v1::shipment_items::add
