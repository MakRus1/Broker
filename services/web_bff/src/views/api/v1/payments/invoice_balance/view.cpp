#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/invoice_balance/view.hpp>

namespace web_bff::views::api::v1::payments::invoice_balance {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1PaymentsInvoiceBalance({.body = {.id = request.body.id,
                                                      .limit = request.body.limit,
                                                      .offset = request.body.offset}},
            session.Access);
    return Response200{.has_more = result.has_more,
        .invoice = Convert(result.invoice),
        .outstanding_minor = result.outstanding_minor,
        .paid_minor = result.paid_minor,
        .payments = Convert(result.payments)};
}
}  // namespace web_bff::views::api::v1::payments::invoice_balance
