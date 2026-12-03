#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/history/view.hpp>

namespace shipments::views::api::v1::shipments::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.items = deps.shipments->GetHistory(organization, request.body)};
}
}  // namespace shipments::views::api::v1::shipments::history
