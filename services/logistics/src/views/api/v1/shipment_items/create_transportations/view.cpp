#include <components/container_plan.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipment_items/create_transportations/view.hpp>

namespace logistics::views::api::v1::shipment_items::create_transportations {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    auto result = deps.container_plan->CreateTransportations(request.body, caller.User());
    return Response201{
        .item = std::move(result.item), .transportation_ids = std::move(result.transportation_ids)};
}
}  // namespace logistics::views::api::v1::shipment_items::create_transportations
