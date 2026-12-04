#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/service_charges/list/view.hpp>

namespace web_bff::views::api::v1::service_charges::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::finance::ApiV1ServiceChargesList;
    const auto result = deps.finance.ApiV1ServiceChargesList(
        api::Request{.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> counterparty_ids;
    std::set<boost::uuids::uuid> contract_ids;
    for (const auto& charge : result.items) {
        counterparty_ids.insert(charge.counterparty_id);
        if (charge.contract_id.has_value())
            contract_ids.insert(*charge.contract_id);
    }
    const auto names = CounterpartyNames(deps.counterparties, counterparty_ids, session.Access);
    const auto contracts = ContractNumbers(deps.contracts, contract_ids, session.Access);
    return Response200{.invoices = Convert(result.invoices),
        .items = Convert(result.items),
        .labels = LabelList({&names, &contracts}),
        .next_after = result.next_after,
        .reporting = Convert(result.reporting),
        .summary = Convert(result.summary)};
}
}  // namespace web_bff::views::api::v1::service_charges::list
