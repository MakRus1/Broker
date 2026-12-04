#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/contracts/list/view.hpp>

namespace web_bff::views::api::v1::contracts::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::contracts::ApiV1ContractsList;
    const auto result = deps.contracts.ApiV1ContractsList(
        api::Request{.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> counterparty_ids;
    std::set<boost::uuids::uuid> own_company_ids;
    for (const auto& item : result.items) {
        counterparty_ids.insert(item.counterparty_id);
        own_company_ids.insert(item.own_company_id);
    }
    const auto counterparties =
        CounterpartyNames(deps.counterparties, counterparty_ids, session.Access);
    const auto own_companies =
        CounterpartyNames(deps.counterparties, own_company_ids, session.Access);

    Response200 response;
    response.items.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::contracts::ContractRegistryRow>(item);
        row.counterparty_name = Label(counterparties, row.counterparty_id);
        row.own_company_name = Label(own_companies, row.own_company_id);
        response.items.push_back(std::move(row));
    }
    if (result.next_cursor.has_value())
        response.next_cursor =
            models::RegistryCursor{.date_value = result.next_cursor.value().date_value,
                .id = result.next_cursor.value().id,
                .scope = result.next_cursor.value().scope,
                .text_value = result.next_cursor.value().text_value};
    return response;
}
}  // namespace web_bff::views::api::v1::contracts::list
