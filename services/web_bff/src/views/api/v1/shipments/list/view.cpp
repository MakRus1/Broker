#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/list/view.hpp>

namespace web_bff::views::api::v1::shipments::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsList;
    const auto result = deps.shipments.ApiV1ShipmentsList(
        api::Request{.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> customer_ids;
    for (const auto& item : result.items)
        customer_ids.insert(item.customer_id);
    const auto names = CounterpartyNames(deps.counterparties, customer_ids, session.Access);

    std::vector<models::shipments::ShipmentRegistryRow> rows;
    rows.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::shipments::ShipmentRegistryRow>(item);
        row.customer_name = Label(names, row.customer_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows), .next_cursor = Convert(result.next_cursor)};
}
}  // namespace web_bff::views::api::v1::shipments::list
