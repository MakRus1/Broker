#pragma once
#include <openapi/models.hpp>

namespace logistics::route_rules {
void ValidateRoute(const models::SetRouteRequest&);
void ValidateActualTimes(const models::RouteSegment&);
}  // namespace logistics::route_rules
