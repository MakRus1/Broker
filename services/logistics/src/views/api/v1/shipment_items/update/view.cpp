#include <components/container_plan.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipment_items/update/view.hpp>

namespace logistics::views::api::v1::shipment_items::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    return Response200{.item = deps.container_plan->UpdatePlannedContainer(request.body, actor)};
}
}  // namespace logistics::views::api::v1::shipment_items::update
