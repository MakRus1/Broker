#include <components/shipments.hpp>
#include <domain/revision.hpp>
#include <domain/shipment_card.hpp>
#include <platform/auth/identity.hpp>
#include <platform/text.hpp>
#include <utility>
#include <views/api/v1/shipments/update/view.hpp>

namespace logistics::views::api::v1::shipments::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();
    const auto& access_token = caller.AccessToken();

    auto& body = request.body;
    if (body.logist.has_value())
        deps.shipments->ValidateLogist(
            organization, access_token, platform::TrimToOptional(body.logist.value()));

    if (body.route_segments.has_value()) {
        const auto previous =
            deps.shipments->GetShipmentRouteSnapshot(organization, body.shipment_id);
        domain::CheckRevision(previous.Revision, body.expected_revision);
        deps.shipment_routes->ResolveRoute(
            access_token, body.route_segments.value(), previous.RouteSegments);
    }

    return Response200{.shipment = deps.shipments->UpdateShipment(organization, actor, body)};
}
}  // namespace logistics::views::api::v1::shipments::update
