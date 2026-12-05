#include <components/inherited_route.hpp>
#include <components/shipments.hpp>
#include <components/transportations.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportations/create/view.hpp>

namespace logistics::views::api::v1::transportations::create {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    const auto& access_token = caller.AccessToken();
    const auto source = deps.shipments->GetShipmentContext(organization, request.body.shipment_id);

    auto result = deps.transportations->CreateTransportation(
        organization, actor, request.body, source, access_token);

    return Response200{.transportation = std::move(result)};
}
}  // namespace logistics::views::api::v1::transportations::create
