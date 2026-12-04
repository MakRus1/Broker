#pragma once
#include <clients/counterparties/client.hpp>
#include <clients/transport_locations/client.hpp>
#include <components/route_details.hpp>
#include <openapi/models.hpp>
#include <string_view>
#include <userver/components/component_base.hpp>

namespace logistics {
class ShipmentRoutes final : public userver::components::ComponentBase {
  public:
    static constexpr std::string_view kName = "shipment-routes";
    ShipmentRoutes(
        const userver::components::ComponentConfig&, const userver::components::ComponentContext&);
    void ResolveRoute(std::string_view access_token,
        std::vector<models::ShipmentRouteSegment>& segments,
        const std::vector<models::ShipmentRouteSegment>& previous) const;

  private:
    route_details::RouteLocations LoadRouteLocations(
        std::string_view access_token, const std::vector<models::ShipmentRouteSegment>&) const;
    void ValidateRouteCounterparties(std::string_view access_token,
        const std::vector<models::ShipmentRouteSegment>&,
        const std::vector<models::ShipmentRouteSegment>&) const;
    clients::counterparties::Client counterparties_;
    clients::transport_locations::Client transport_locations_;
};
}  // namespace logistics

template <>
inline constexpr bool userver::components::kHasValidate<logistics::ShipmentRoutes> = true;
