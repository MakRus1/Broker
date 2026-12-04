#include <converters/references.hpp>
#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/cards/list/view.hpp>

namespace web_bff::views::api::v1::sales::cards::list {
using namespace ::web_bff::converters::sales;
using ::web_bff::converters::CounterpartyNames;
using ::web_bff::converters::Ids;
using ::web_bff::converters::Label;
using ::web_bff::converters::Unavailable;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesCardsList;
    const auto result = deps.sales.ApiV1SalesCardsList(
        {.body = Convert<api::RequestBody>(request.body)}, session.Access);
    const auto names = CounterpartyNames(deps.counterparties,
        Ids(result.items, [](const auto& item) { return std::optional{item.customer_id}; }),
        session.Access);

    std::vector<models::sales::SalesCardRegistryRow> rows;
    rows.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::sales::SalesCardRegistryRow>(item);
        row.customer_name = Label(names, row.customer_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = result.next_cursor.has_value()
            ? std::optional{Convert(result.next_cursor.value())}
            : std::nullopt,
        .unavailable = Unavailable({{models::RegistryReference::Counterparties, &names}})};
}
}  // namespace web_bff::views::api::v1::sales::cards::list
