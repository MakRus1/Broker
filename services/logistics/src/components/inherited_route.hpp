#pragma once
#include <models/shipment_context.hpp>
#include <openapi/models.hpp>

namespace logistics::route_rules {
bool HasRouteData(const models::RouteSegment&);
const models::ShipmentContext& FindShipmentContext(
    const std::vector<models::ShipmentContext>&, const boost::uuids::uuid&);
void InheritRoute(models::Transportation&, const models::ShipmentContext&);
}  // namespace logistics::route_rules
