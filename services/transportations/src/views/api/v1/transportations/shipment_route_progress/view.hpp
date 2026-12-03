#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportations/shipment_route_progress/requests.hpp>
#include <views/api/v1/transportations/shipment_route_progress/responses.hpp>

namespace transportations::views::api::v1::transportations::shipment_route_progress {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transportations::views::api::v1::transportations::shipment_route_progress
