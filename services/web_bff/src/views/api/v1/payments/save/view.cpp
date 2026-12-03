#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/save/view.hpp>

namespace web_bff::views::api::v1::payments::save {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1PaymentsSave({.body = Convert(request.body)}, session.Access);
    return Response200{.allocated_minor = result.allocated_minor,
        .allocations = Convert(result.allocations),
        .payment = Convert(result.payment),
        .unallocated_minor = result.unallocated_minor};
}
}  // namespace web_bff::views::api::v1::payments::save
