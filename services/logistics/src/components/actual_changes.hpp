#pragma once
#include <openapi/models.hpp>

namespace logistics::route_rules {
enum class ActualChange { Record, Correction };
std::size_t ApplyActual(models::Transportation&, const boost::uuids::uuid&, models::EventKind,
    std::chrono::system_clock::time_point, ActualChange);
}  // namespace logistics::route_rules
