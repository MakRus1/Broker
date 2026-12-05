#include <components/actuals.hpp>
#include <components/inherited_route.hpp>
#include <components/shipments.hpp>
#include <domain/revision.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_actuals/correct/view.hpp>

namespace logistics::views::api::v1::transportation_actuals::correct {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    auto transportation =
        deps.transportations->FindTransportation(organization, request.body.transportation_id);
    domain::CheckRevision(transportation.revision, request.body.expected_revision);

    const auto source =
        deps.shipments->GetShipmentContext(organization, transportation.shipment_id);

    auto result = deps.actuals->CorrectActual(
        organization, actor, request.body, source, std::move(transportation));

    return Response200{.transportation = std::move(result)};
}
}  // namespace logistics::views::api::v1::transportation_actuals::correct
