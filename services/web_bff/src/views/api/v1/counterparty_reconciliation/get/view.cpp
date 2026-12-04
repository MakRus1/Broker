#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/counterparty_reconciliation/get/view.hpp>

namespace web_bff::views::api::v1::counterparty_reconciliation::get {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    const auto& session = platform::browser::GetBrowserSession(context);
    const auto& body = request.body;
    const auto result = deps.finance.ApiV1CounterpartyReconciliationGet(
        {.body = {.contract_id = body.contract_id,
             .counterparty_id = body.counterparty_id,
             .currency = body.currency,
             .date_from = body.date_from,
             .date_to = body.date_to,
             .own_company_id = body.own_company_id}},
        session.Access);
    // Акт показывает свою компанию каждой операции по названию.
    std::set<boost::uuids::uuid> own_company_ids;
    for (const auto& operation : result.operations)
        own_company_ids.insert(operation.own_company_id);
    const auto names = CounterpartyNames(deps.counterparties, own_company_ids, session.Access);
    return Response200{.labels = LabelList({&names}),
        .operations = Convert(result.operations),
        .totals = Convert(result.totals)};
}
}  // namespace web_bff::views::api::v1::counterparty_reconciliation::get
