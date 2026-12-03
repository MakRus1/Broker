#include <components/invoices.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/invoices/detach_service_charge/view.hpp>

namespace finance::views::api::v1::invoices::detach_service_charge {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto organization = caller.Organization();

    auto result = deps.invoices->DetachServiceCharge(organization, identity, request.body);
    return Response200{.charges = std::move(result.charges), .invoice = std::move(result.invoice)};
}
}  // namespace finance::views::api::v1::invoices::detach_service_charge
