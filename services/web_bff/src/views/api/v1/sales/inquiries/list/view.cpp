#include <converters/references.hpp>
#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/inquiries/list/view.hpp>

namespace web_bff::views::api::v1::sales::inquiries::list {
using namespace ::web_bff::converters::sales;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesInquiriesList;
    const auto result = deps.sales.ApiV1SalesInquiriesList(
        {.body = Convert<api::RequestBody>(request.body)}, session.Access);
    std::set<boost::uuids::uuid> customer_ids;
    std::set<boost::uuids::uuid> shipment_ids;
    for (const auto& item : result.items) {
        customer_ids.insert(item.customer_id);
        if (item.shipment_id.has_value())
            shipment_ids.insert(*item.shipment_id);
    }
    const auto names =
        converters::CounterpartyNames(deps.counterparties, customer_ids, session.Access);
    const auto shipments =
        converters::ShipmentNumbers(deps.shipments, shipment_ids, session.Access);

    std::vector<models::sales::InquiryRegistryRow> rows;
    rows.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::sales::InquiryRegistryRow>(item);
        row.customer_name = converters::Label(names, row.customer_id);
        row.shipment_number = converters::Label(shipments, row.shipment_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = result.next_cursor.has_value()
            ? std::optional{Convert(result.next_cursor.value())}
            : std::nullopt};
}
}  // namespace web_bff::views::api::v1::sales::inquiries::list
