#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/save/view.hpp>

namespace web_bff::views::api::v1::payments::save {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1PaymentsSave({.body = Convert(request.body)}, session.Access);
    const auto names = CounterpartyNames(deps.counterparties,
        {result.payment.counterparty_id, result.payment.own_company_id}, session.Access);
    return Response200{.allocated_minor = result.allocated_minor,
        .allocations = Convert(result.allocations),
        .labels = LabelList({&names}),
        .payment = Convert(result.payment),
        .unallocated_minor = result.unallocated_minor};
}
}  // namespace web_bff::views::api::v1::payments::save
