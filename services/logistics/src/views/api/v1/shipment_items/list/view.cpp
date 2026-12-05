#include <components/container_plan.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipment_items/list/view.hpp>

namespace logistics::views::api::v1::shipment_items::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& body = request.body;
    auto result = deps.container_plan->ListPlan(caller.Organization(), body);
    return Response200{.items = std::move(result.items),
        .plan_revision = result.plan_revision,
        .unplanned_items = std::move(result.unplanned_items)};
}
}  // namespace logistics::views::api::v1::shipment_items::list
