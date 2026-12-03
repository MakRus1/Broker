#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/get/view.hpp>

namespace shipments::views::api::v1::shipments::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{
        .shipment = deps.shipments->GetShipment(organization, request.body.shipment_id)};
}
}  // namespace shipments::views::api::v1::shipments::get
