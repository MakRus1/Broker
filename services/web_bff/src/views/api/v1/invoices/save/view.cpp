#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/invoices/save/view.hpp>

namespace web_bff::views::api::v1::invoices::save {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1InvoicesSave({.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> counterparty_ids{
        result.invoice.counterparty_id, result.invoice.own_company_id};
    std::set<boost::uuids::uuid> contract_ids;
    if (result.invoice.contract_id.has_value())
        contract_ids.insert(*result.invoice.contract_id);
    for (const auto& charge : result.charges)
        counterparty_ids.insert(charge.counterparty_id);
    const auto names = CounterpartyNames(deps.counterparties, counterparty_ids, session.Access);
    const auto contracts = ContractNumbers(deps.contracts, contract_ids, session.Access);
    return Response200{.charges = Convert(result.charges),
        .invoice = Convert(result.invoice),
        .labels = LabelList({&names, &contracts})};
}
}  // namespace web_bff::views::api::v1::invoices::save
