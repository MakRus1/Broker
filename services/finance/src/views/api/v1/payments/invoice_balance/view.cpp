#include <components/payments.hpp>
#include <platform/auth/identity.hpp>
#include <utility>
#include <views/api/v1/payments/invoice_balance/view.hpp>

namespace finance::views::api::v1::payments::invoice_balance {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    auto result = deps.payments->GetInvoiceBalance(organization, request.body);
    return Response200{.invoice = std::move(result.invoice),
        .next_after = result.next_after,
        .outstanding_minor = std::move(result.outstanding_minor),
        .paid_minor = std::move(result.paid_minor),
        .payments = std::move(result.payments)};
}
}  // namespace finance::views::api::v1::payments::invoice_balance
