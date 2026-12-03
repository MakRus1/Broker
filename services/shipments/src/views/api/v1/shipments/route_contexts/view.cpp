#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/route_contexts/view.hpp>

namespace shipments::views::api::v1::shipments::route_contexts {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.items = deps.shipments->GetTransportationContexts(
                           organization, request.body.shipment_ids)};
}
}  // namespace shipments::views::api::v1::shipments::route_contexts
