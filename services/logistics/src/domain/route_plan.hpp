#pragma once
#include <map>
#include <openapi/models.hpp>

namespace logistics::domain::route_plan {
using RouteLocations = std::map<boost::uuids::uuid, models::TransportLocation>;
void ResolveRouteDetails(std::vector<models::ShipmentRouteSegment>& segments,
    const std::vector<models::ShipmentRouteSegment>& previous, const RouteLocations& locations);
}  // namespace logistics::domain::route_plan
