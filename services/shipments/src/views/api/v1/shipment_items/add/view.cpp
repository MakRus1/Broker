#include <components/container_plan.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipment_items/add/view.hpp>

namespace shipments::views::api::v1::shipment_items::add {
Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    const auto& actor = platform::auth::GetIdentity(context);
    return Response201{.item = deps.container_plan->AddPlannedContainer(request.body, actor)};
}
}  // namespace shipments::views::api::v1::shipment_items::add
