#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/settings/view.hpp>

namespace logistics::views::api::v1::shipments::settings {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    auto settings = deps.shipments->GetSettings(
        caller.Organization(), caller.AccessToken(), request.body.customer_id);
    return Response200{.customer_logist = std::move(settings.customer_logist),
        .number_template = std::move(settings.number_template),
        .planned_containers = settings.planned_containers,
        .reset_number_yearly = settings.reset_number_yearly,
        .route_types = std::move(settings.route_types),
        .statuses = std::move(settings.statuses)};
}
}  // namespace logistics::views::api::v1::shipments::settings
