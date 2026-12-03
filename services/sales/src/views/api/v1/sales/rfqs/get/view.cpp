#include <components/rfq.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/rfqs/get/view.hpp>

namespace sales::views::api::v1::sales::rfqs::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.item = deps.rfq->FindRfq(organization, request.body.id)};
}
}  // namespace sales::views::api::v1::sales::rfqs::get
