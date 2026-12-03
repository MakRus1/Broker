#include <components/inherited_route.hpp>
#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/get/view.hpp>

namespace transportations::views::api::v1::transportations::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto transportation =
        deps.transportations->FindTransportation(organization, request.body.transportation_id);

    const auto& access_token = caller.AccessToken();
    const auto source =
        deps.route_integrations->GetShipmentContext(access_token, transportation.shipment_id);
    route_rules::InheritRoute(transportation, source);

    return Response200{.transportation = std::move(transportation)};
}
}  // namespace transportations::views::api::v1::transportations::get
