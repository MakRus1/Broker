#pragma once
#include <map>
#include <openapi/models.hpp>
#include <string>

namespace logistics::models {
using RailwayStations = std::map<boost::uuids::uuid, RailwayStation>;
}  // namespace logistics::models
