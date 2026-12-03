#include <components/rfq.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/rfqs/list/view.hpp>

namespace sales::views::api::v1::sales::rfqs::list {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.items = deps.rfq->ListRfqs(organization, request.body.id)};
}
}  // namespace sales::views::api::v1::sales::rfqs::list
