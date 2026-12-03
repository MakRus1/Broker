#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/invoices/service_charge_candidates/view.hpp>

namespace web_bff::views::api::v1::invoices::service_charge_candidates {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.finance.ApiV1InvoicesServiceChargeCandidates(
        {.body = Convert(request.body)}, session.Access);
    return Response200{.items = Convert(result.items), .next_after = result.next_after};
}
}  // namespace web_bff::views::api::v1::invoices::service_charge_candidates
