#include <components/routes.hpp>
#include <components/shipments.hpp>
#include <domain/revision.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_routes/set/view.hpp>

namespace logistics::views::api::v1::transportation_routes::set {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    auto loaded =
        deps.transportations->FindTransportation(organization, request.body.transportation_id);
    domain::CheckRevision(loaded.revision, request.body.expected_revision);

    const auto& access_token = caller.AccessToken();
    const auto source = deps.shipments->GetShipmentContext(organization, loaded.shipment_id);
    auto result = deps.routes->SaveRoute(
        organization, actor, access_token, request.body, source, std::move(loaded));

    return Response200{.transportation = std::move(result)};
}
}  // namespace logistics::views::api::v1::transportation_routes::set
