#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/list/view.hpp>

namespace web_bff::views::api::v1::payments::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1PaymentsList({.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> parties;
    for (const auto& item : result.items) {
        parties.insert(item.counterparty_id);
        parties.insert(item.own_company_id);
    }
    const auto names = CounterpartyNames(deps.counterparties, parties, session.Access);

    std::vector<models::finance::PaymentRegistryRow> rows;
    rows.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::finance::PaymentRegistryRow>(item);
        row.counterparty_name = Label(names, row.counterparty_id);
        row.own_company_name = Label(names, row.own_company_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = Convert(result.next_cursor),
        .unavailable = Unavailable({{models::RegistryReference::Counterparties, &names}})};
}
}  // namespace web_bff::views::api::v1::payments::list
