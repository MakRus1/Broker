#include <boost/uuid/uuid_io.hpp>
#include <converters/container_facts.hpp>
#include <converters/shipments.hpp>
#include <domain/container_plan.hpp>
#include <set>

namespace {
using logistics::ContainerKey;
using logistics::ContainerPlan;
using logistics::ContainerPlanSnapshot;

// Созданные перевозки раскладываются по позициям плана; перевозки без позиции с тем же
// типом и принадлежностью контейнера показываются отдельно.
ContainerPlan ReconcileContainerPlan(const ContainerPlanSnapshot& snapshot) {
    ContainerPlan result;

    std::set<ContainerKey> planned;
    for (const auto& item : snapshot.Items)
        planned.emplace(item.ContainerType, item.Ownership);

    for (const auto& fact : snapshot.Facts) {
        if (fact.ContainerType.has_value() && fact.Ownership.has_value()) {
            const ContainerKey key{fact.ContainerType.value(), fact.Ownership.value()};
            result.Totals[key].Created += fact.Quantity;
            if (planned.contains(key))
                continue;
        }
        result.Unplanned.push_back(logistics::converters::Convert(fact));
    }
    return result;
}

}  // namespace

namespace logistics::domain::container_plan {
models::ContainerPlanListResult BuildPlanPage(const ContainerPlanSnapshot& snapshot,
    const std::optional<boost::uuids::uuid>& after, std::int64_t limit) {
    auto plan = ReconcileContainerPlan(snapshot);
    models::ContainerPlanListResult result;
    result.plan_revision = snapshot.PlanRevision;
    result.unplanned_items = std::move(plan.Unplanned);

    for (const auto& row : snapshot.Items) {
        if (after.has_value() && row.Id <= after.value())
            continue;
        if (result.items.size() >= static_cast<std::size_t>(limit))
            break;
        result.items.push_back(
            converters::Convert(row, plan.Totals[{row.ContainerType, row.Ownership}]));
    }

    return result;
}

}  // namespace logistics::domain::container_plan
