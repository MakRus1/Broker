#include <components/inquiries.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/inquiries/get/view.hpp>

namespace sales::views::api::v1::sales::inquiries::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    return Response200{.item = deps.inquiries->FindInquiry(organization, request.body.id)};
}
}  // namespace sales::views::api::v1::sales::inquiries::get
