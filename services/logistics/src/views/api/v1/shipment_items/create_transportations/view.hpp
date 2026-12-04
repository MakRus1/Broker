#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipment_items/create_transportations/requests.hpp>
#include <views/api/v1/shipment_items/create_transportations/responses.hpp>

namespace logistics::views::api::v1::shipment_items::create_transportations {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace logistics::views::api::v1::shipment_items::create_transportations
