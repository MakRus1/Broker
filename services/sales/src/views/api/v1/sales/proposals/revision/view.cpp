#include <components/proposals.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/proposals/revision/view.hpp>

namespace sales::views::api::v1::sales::proposals::revision {
Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    const auto organization = platform::auth::GetOrganization(platform::auth::GetIdentity(context));
    return Response200{.item = deps.proposals->GetProposalRevision(organization, request.body)};
}
}  // namespace sales::views::api::v1::sales::proposals::revision
