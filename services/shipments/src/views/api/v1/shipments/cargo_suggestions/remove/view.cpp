#include <components/cargo_suggestions.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/cargo_suggestions/remove/view.hpp>

namespace shipments::views::api::v1::shipments::cargo_suggestions::remove {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.deleted = deps.cargo_suggestions->RemoveSuggestion(
                           organization, request.body.customer_id, request.body.value)};
}
}  // namespace shipments::views::api::v1::shipments::cargo_suggestions::remove
