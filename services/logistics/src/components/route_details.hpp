#pragma once
#include <map>
#include <openapi/models.hpp>

namespace logistics::route_details {
using RouteLocations = std::map<boost::uuids::uuid, models::TransportLocation>;
void ResolveRouteDetails(std::vector<models::ShipmentRouteSegment>& segments,
    const std::vector<models::ShipmentRouteSegment>& previous, const RouteLocations& locations);
}  // namespace logistics::route_details
