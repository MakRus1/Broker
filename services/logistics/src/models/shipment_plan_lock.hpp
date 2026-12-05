#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <userver/storages/postgres/io/uuid.hpp>

namespace logistics::models {
// Поставка, заблокированная для изменения плана контейнеров.
struct ShipmentPlanLock {
    boost::uuids::uuid CustomerId{};
    std::int64_t PlanRevision{};
};
}  // namespace logistics::models
