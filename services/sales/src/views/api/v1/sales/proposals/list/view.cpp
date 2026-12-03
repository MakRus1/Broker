#include <components/proposals.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/proposals/list/view.hpp>

namespace sales::views::api::v1::sales::proposals::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    return Response200{.items = deps.proposals->ListProposals(organization, request.body.id)};
}
}  // namespace sales::views::api::v1::sales::proposals::list
