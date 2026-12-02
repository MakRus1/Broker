#include <components/shipments.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/history/view.hpp>

namespace shipments::views::api::v1::shipments::history {
Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    const auto organization = platform::auth::GetOrganization(platform::auth::GetIdentity(context));
    return Response200{.items = deps.shipments->GetHistory(organization, request.body)};
}
}  // namespace shipments::views::api::v1::shipments::history
