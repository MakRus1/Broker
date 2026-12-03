#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/shipment_route_progress/requests.hpp>
#include <views/api/v1/transportations/shipment_route_progress/responses.hpp>

namespace web_bff::views::api::v1::transportations::shipment_route_progress {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::transportations::shipment_route_progress
