#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/route_segments/register_usage/view.hpp>

namespace shipments::views::api::v1::shipments::route_segments::register_usage {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    deps.shipments->RegisterRouteUsage(organization, request.body);
    return Response200{.registered = true};
}
}  // namespace shipments::views::api::v1::shipments::route_segments::register_usage
