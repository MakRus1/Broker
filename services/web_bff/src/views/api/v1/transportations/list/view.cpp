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
    const auto shipments = clients::shipments::ListByIds(deps.shipments,
        Ids(result.items, [](const auto& item) { return std::optional{item.shipment_id}; }),
        session.Access);
    Labels numbers;
    std::map<boost::uuids::uuid, boost::uuids::uuid> customers;
    if (shipments.has_value()) {
        numbers.emplace();
        for (const auto& shipment : *shipments) {
            numbers->emplace(shipment.id, shipment.number);
            customers.emplace(shipment.id, shipment.customer_id);
        }
    }
    std::set<boost::uuids::uuid> customer_ids;
    for (const auto& [shipment, customer] : customers)
        customer_ids.insert(customer);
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
    return Response200{.items = std::move(rows),
        .next_cursor = cursor,
        .unavailable = Unavailable({{models::RegistryReference::Shipments, &numbers},
            {models::RegistryReference::Counterparties, &names}})};
}
}  // namespace web_bff::views::api::v1::transportations::list
