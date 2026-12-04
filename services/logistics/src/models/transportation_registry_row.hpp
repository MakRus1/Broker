#pragma once
#include <models/pg/transportation_raw.hpp>
#include <string>

namespace logistics::models {
struct TransportationRegistryRow {
    models::pg::TransportationRaw Transportation;
    std::string SortKey;
};
}  // namespace logistics::models
