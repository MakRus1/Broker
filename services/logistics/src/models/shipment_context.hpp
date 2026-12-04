#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <openapi/models.hpp>
#include <optional>
#include <string>
#include <vector>

namespace logistics::models {
// Данные поставки, которые наследует перевозка: маршрут и условия перевозки.
struct ShipmentContext {
    boost::uuids::uuid shipment_id{};
    std::int64_t revision{};
    std::vector<ShipmentRouteSegment> route_segments;
    std::optional<std::string> incoterms;
    std::optional<std::string> carriage_terms;
    std::optional<std::string> loading;
};
}  // namespace logistics::models
