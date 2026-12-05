#include <converters/logistics.hpp>
#include <converters/references.hpp>
#include <converters/registry.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/list/view.hpp>

namespace web_bff::views::api::v1::shipments::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result =
        deps.logistics.ApiV1ShipmentsList({.body = std::move(request.body)}, session.Access);
    std::set<boost::uuids::uuid> customer_ids;
    for (const auto& item : result.items)
        customer_ids.insert(item.customer_id);
    const auto names = CounterpartyNames(deps.counterparties, customer_ids, session.Access);

    std::vector<models::logistics::ShipmentRegistryRow> rows;
    rows.reserve(result.items.size());
    for (auto& item : result.items) {
        auto row = ShipmentRow(std::move(item));
        row.customer_name = Label(names, row.customer_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = ConvertRegistryCursor<models::RegistryCursor>(result.next_cursor)};
}
}  // namespace web_bff::views::api::v1::shipments::list
