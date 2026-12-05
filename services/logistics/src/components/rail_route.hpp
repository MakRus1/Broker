#pragma once
#include <models/railway_stations.hpp>
#include <openapi/models.hpp>
#include <string>
#include <vector>

namespace logistics::route_rules {
std::vector<boost::uuids::uuid> GetRailwayStationIds(const models::SetRouteRequest& request);
void ResolveRailwayStations(models::SetRouteRequest& request,
    const models::Transportation& previous, const models::RailwayStations& stations);
// ЖД-участок хранит отправление и назначение только в rail.
void NormalizeRailLocations(models::RouteSegment& segment);
}  // namespace logistics::route_rules
