#pragma once
#include <models/pg/shipment_raw.hpp>
#include <optional>
#include <string>

namespace logistics::models {
struct ShipmentRegistryRow {
    pg::ShipmentRaw Shipment;
    std::string TextKey;
    std::optional<userver::utils::datetime::Date> DateKey;
};
}  // namespace logistics::models
