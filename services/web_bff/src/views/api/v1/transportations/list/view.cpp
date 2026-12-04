#include <clients/shipments.hpp>
#include <converters/references.hpp>
#include <converters/transportations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/list/view.hpp>

#include <map>

namespace web_bff::views::api::v1::transportations::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::transportations::ApiV1TransportationsList;
    const auto result = deps.transportations.ApiV1TransportationsList(
        api::Request{.body = Convert(request.body)}, session.Access);
    std::optional<models::RegistryCursor> cursor;
    if (result.next_cursor.has_value())
        cursor = models::RegistryCursor{.id = result.next_cursor.value().id,
            .scope = result.next_cursor.value().scope,
            .text_value = result.next_cursor.value().text_value};

    // У перевозки есть только shipment_id: номер и клиент берутся из поставки.
    std::set<boost::uuids::uuid> shipment_ids;
    for (const auto& item : result.items)
        shipment_ids.insert(item.shipment_id);
    Labels numbers;
    std::map<boost::uuids::uuid, boost::uuids::uuid> customers;
    std::set<boost::uuids::uuid> customer_ids;
    for (const auto& shipment :
        clients::shipments::ListByIds(deps.shipments, shipment_ids, session.Access)) {
        numbers.emplace(shipment.id, shipment.number);
        customers.emplace(shipment.id, shipment.customer_id);
        customer_ids.insert(shipment.customer_id);
    }
    const auto names = CounterpartyNames(deps.counterparties, customer_ids, session.Access);

    std::vector<models::transportations::TransportationRegistryRow> rows;
    rows.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::transportations::TransportationRegistryRow>(item);
        row.shipment_number = Label(numbers, row.shipment_id);
        if (const auto customer = customers.find(row.shipment_id); customer != customers.end())
            row.customer_name = Label(names, customer->second);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows), .next_cursor = cursor};
}
}  // namespace web_bff::views::api::v1::transportations::list
