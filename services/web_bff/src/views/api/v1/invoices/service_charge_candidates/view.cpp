#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/invoices/service_charge_candidates/view.hpp>

namespace web_bff::views::api::v1::invoices::service_charge_candidates {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.finance.ApiV1InvoicesServiceChargeCandidates(
        {.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> counterparty_ids;
    for (const auto& charge : result.items)
        counterparty_ids.insert(charge.counterparty_id);
    const auto names = CounterpartyNames(deps.counterparties, counterparty_ids, session.Access);
    return Response200{.items = Convert(result.items),
        .labels = LabelList({&names}),
        .next_after = result.next_after};
}
}  // namespace web_bff::views::api::v1::invoices::service_charge_candidates
