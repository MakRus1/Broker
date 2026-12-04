#pragma once
#include <map>
#include <models/container_totals.hpp>
#include <models/pg/container_fact.hpp>
#include <models/pg/shipment_item.hpp>
#include <openapi/models.hpp>

namespace logistics {
using ContainerKey = std::pair<std::string, std::string>;

// План контейнеров поставки и созданные по нему перевозки в одном снимке базы.
struct ContainerPlanSnapshot {
    std::vector<models::pg::ShipmentItem> Items;
    std::vector<models::pg::ContainerFact> Facts;
    std::int64_t PlanRevision{};
};

struct ContainerPlan {
    std::map<ContainerKey, ContainerTotals> Totals;
    std::vector<models::ContainerFact> Unplanned;
};

}  // namespace logistics
