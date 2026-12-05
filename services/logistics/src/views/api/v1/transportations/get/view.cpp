#include <components/inherited_route.hpp>
#include <components/shipments.hpp>
#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/get/view.hpp>

namespace logistics::views::api::v1::transportations::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto transportation =
        deps.transportations->FindTransportation(organization, request.body.transportation_id);

    const auto source =
        deps.shipments->GetShipmentContext(organization, transportation.shipment_id);
    route_rules::InheritRoute(transportation, source);

    return Response200{.transportation = std::move(transportation)};
}
}  // namespace logistics::views::api::v1::transportations::get
