#include <components/proposals.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/proposals/action/view.hpp>

namespace sales::views::api::v1::sales::proposals::action {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();

    return Response200{
        .item = deps.proposals->ApplyProposalAction(organization, actor, request.body)};
}
}  // namespace sales::views::api::v1::sales::proposals::action
