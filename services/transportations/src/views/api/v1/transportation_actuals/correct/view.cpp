#include <components/actuals.hpp>
#include <components/inherited_route.hpp>
#include <domain/revision.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_actuals/correct/view.hpp>

namespace transportations::views::api::v1::transportation_actuals::correct {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    auto transportation =
        deps.transportations->FindTransportation(organization, request.body.transportation_id);
    domain::CheckRevision(transportation.revision, request.body.expected_revision);

    const auto& access_token = caller.AccessToken();
    const auto source =
        deps.route_integrations->GetShipmentContext(access_token, transportation.shipment_id);

    auto result = deps.actuals->CorrectActual(
        organization, actor, access_token, request.body, source, std::move(transportation));

    return Response200{.transportation = std::move(result)};
}
}  // namespace transportations::views::api::v1::transportation_actuals::correct
