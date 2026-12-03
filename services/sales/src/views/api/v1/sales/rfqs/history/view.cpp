#include <components/sales_history.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/rfqs/history/view.hpp>

namespace sales::views::api::v1::sales::rfqs::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    return Response200{.items = deps.history->GetRfqHistory(organization, request.body)};
}
}  // namespace sales::views::api::v1::sales::rfqs::history
