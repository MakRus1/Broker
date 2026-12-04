#pragma once
#include <openapi/models.hpp>

namespace logistics::route_rules {
void ValidateRoadDetails(const models::SetRouteRequest& request);
}
