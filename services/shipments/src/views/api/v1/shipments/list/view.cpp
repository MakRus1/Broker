#include <components/shipment_registry.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/list/view.hpp>

namespace shipments::views::api::v1::shipments::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    auto result = deps.shipment_registry->FindShipments(request.body, organization);
    return Response200{
        .items = std::move(result.items), .next_cursor = std::move(result.next_cursor)};
}
}  // namespace shipments::views::api::v1::shipments::list
