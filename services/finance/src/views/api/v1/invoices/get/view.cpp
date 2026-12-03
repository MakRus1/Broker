#include <components/invoices.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/invoices/get/view.hpp>

namespace finance::views::api::v1::invoices::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.invoices->FindInvoice(organization, request.body);
    return Response200{.charges = std::move(result.charges), .invoice = std::move(result.invoice)};
}
}  // namespace finance::views::api::v1::invoices::get
