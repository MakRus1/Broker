#include <components/sales_history.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/inquiries/history/view.hpp>

namespace sales::views::api::v1::sales::inquiries::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    return Response200{.items = deps.history->GetInquiryHistory(organization, request.body)};
}
}  // namespace sales::views::api::v1::sales::inquiries::history
