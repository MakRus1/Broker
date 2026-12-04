#include <components/container_plan.hpp>
#include <components/container_plan_calculation.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipment_items/list/view.hpp>

namespace logistics::views::api::v1::shipment_items::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& body = request.body;
    const auto snapshot = deps.container_plan->LoadPlan(caller.Organization(), body.shipment_id);
    auto result = container_plan::BuildPlanPage(snapshot, body.after, body.limit);
    return Response200{.items = std::move(result.items),
        .plan_revision = result.plan_revision,
        .unplanned_items = std::move(result.unplanned_items)};
}
}  // namespace logistics::views::api::v1::shipment_items::list
