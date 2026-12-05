#include <components/routes.hpp>
#include <components/transportations.hpp>
#include <domain/revision.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_actuals/correct/view.hpp>

namespace logistics::views::api::v1::transportation_actuals::correct {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    const auto current =
        deps.transportations->FindTransportation(organization, request.body.transportation_id);
    domain::CheckRevision(current.revision, request.body.expected_revision);
    auto result = deps.routes->CorrectActual(organization, caller.User(), request.body, current);
    return Response200{.transportation = std::move(result)};
}
}  // namespace logistics::views::api::v1::transportation_actuals::correct
