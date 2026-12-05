#pragma once

#include <cstdint>
#include <openapi/models.hpp>
#include <vector>

namespace logistics::models {
struct ShipmentRouteSnapshot {
    std::int64_t Revision{};
    std::vector<ShipmentRouteSegment> RouteSegments;
};
}  // namespace logistics::models
