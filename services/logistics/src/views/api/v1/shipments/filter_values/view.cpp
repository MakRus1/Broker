#include <platform/auth/identity.hpp>
#include <registry/shipments.hpp>
#include <utility>
#include <views/api/v1/shipments/filter_values/view.hpp>

namespace logistics::views::api::v1::shipments::filter_values {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    auto result = shipment_registry::FilterValues(deps.pg_cluster, request.body, organization);
    return Response200{.fields = std::move(result.fields),
        .next_after = std::move(result.next_after),
        .values = std::move(result.values)};
}
}  // namespace logistics::views::api::v1::shipments::filter_values
