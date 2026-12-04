#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/service_charges/registry/view.hpp>

namespace web_bff::views::api::v1::service_charges::registry {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1ServiceChargesRegistry({.body = Convert(request.body)}, session.Access);
    const auto& items = result.items;
    const auto names = CounterpartyNames(deps.counterparties,
        Ids(items, [](const auto& item) { return std::optional{item.counterparty_id}; }),
        session.Access);
    const auto shipments = ShipmentNumbers(deps.shipments,
        Ids(items, [](const auto& item) { return item.shipment_id; }), session.Access);
    const auto containers = ContainerNumbers(deps.transportations,
        Ids(items, [](const auto& item) { return item.transportation_id; }), session.Access);

    std::vector<models::finance::ServiceChargeRegistryRow> rows;
    rows.reserve(items.size());
    for (const auto& item : items) {
        auto row = Convert<models::finance::ServiceChargeRegistryRow>(item);
        for (const auto& invoice : result.invoices)
            if (invoice.service_charge_id == item.id)
                row.invoice = Convert(invoice);
        row.counterparty_name = Label(names, row.counterparty_id);
        row.shipment_number = Label(shipments, row.shipment_id);
        row.container_number = Label(containers, row.transportation_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = Convert(result.next_cursor),
        .unavailable = Unavailable({{models::RegistryReference::Counterparties, &names},
            {models::RegistryReference::Shipments, &shipments},
            {models::RegistryReference::Transportations, &containers}})};
}
}  // namespace web_bff::views::api::v1::service_charges::registry
