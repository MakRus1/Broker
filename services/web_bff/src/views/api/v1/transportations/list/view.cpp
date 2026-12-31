#include <converters/logistics.hpp>
#include <converters/references.hpp>
#include <converters/registry.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/list/view.hpp>

#include <map>

namespace web_bff::views::api::v1::transportations::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) try {
    auto result =
        deps.logistics.ApiV1TransportationsList({.body = std::move(request.body)}, session.Access);

    // У перевозки есть только shipment_id: номер и клиент берутся из поставки.
    std::set<boost::uuids::uuid> shipment_ids;
    for (const auto& item : result.items)
        shipment_ids.insert(item.shipment_id);
    Labels numbers;
    std::map<boost::uuids::uuid, boost::uuids::uuid> customers;
    std::set<boost::uuids::uuid> customer_ids;
    for (const auto& shipment :
        clients::logistics::ShipmentsByIds(deps.logistics, shipment_ids, session.Access)) {
        numbers.emplace(shipment.id, shipment.number);
        customers.emplace(shipment.id, shipment.customer_id);
        customer_ids.insert(shipment.customer_id);
    }
    const auto names = CounterpartyNames(deps.counterparties, customer_ids, session.Access);

    std::vector<models::logistics::TransportationRegistryRow> rows;
    rows.reserve(result.items.size());
    for (auto& item : result.items) {
        auto row = TransportationRow(std::move(item));
        row.shipment_number = Label(numbers, row.shipment_id);
        if (const auto customer = customers.find(row.shipment_id); customer != customers.end())
            row.customer_name = Label(names, customer->second);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = ConvertRegistryCursor<models::RegistryCursor>(result.next_cursor)};
} catch (const ::web_bff::clients::logistics::ApiV1TransportationsList::Error429&) {

    return Response429{
        .error = "rate_limited", .message = "Слишком много запросов к реестру перевозок"};
}
}  // namespace web_bff::views::api::v1::transportations::list
