#include <components/routes.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/transportation_routes/usage/view.hpp>

namespace transportations::views::api::v1::transportation_routes::usage {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.routes->FindRouteUsage(organization, request.body.shipment_id);

    return Response200{.segment_ids = std::move(result.segment_ids)};
}
}  // namespace transportations::views::api::v1::transportation_routes::usage
