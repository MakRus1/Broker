#include <components/cargo_suggestions.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/shipments/cargo_suggestions/view.hpp>

namespace logistics::views::api::v1::shipments::cargo_suggestions {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.items = deps.cargo_suggestions->FindSuggestions(organization,
                           request.body.customer_id, request.body.query.value_or(""))};
}
}  // namespace logistics::views::api::v1::shipments::cargo_suggestions
