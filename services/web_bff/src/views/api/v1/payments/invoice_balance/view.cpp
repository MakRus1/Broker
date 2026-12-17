#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/invoice_balance/view.hpp>

namespace web_bff::views::api::v1::payments::invoice_balance {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1PaymentsInvoiceBalance({.body = {.after = Convert(request.body.after),
                                                      .id = request.body.id,
                                                      .limit = request.body.limit}},
            session.Access);
    return Response200{.invoice = Convert(result.invoice),
        .next_after = Convert(result.next_after),
        .outstanding_minor = result.outstanding_minor,
        .paid_minor = result.paid_minor,
        .payments = Convert(result.payments)};
}
}  // namespace web_bff::views::api::v1::payments::invoice_balance
