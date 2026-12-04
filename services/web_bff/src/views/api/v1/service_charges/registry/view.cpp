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
    std::set<boost::uuids::uuid> counterparty_ids;
    std::set<boost::uuids::uuid> shipment_ids;
    std::set<boost::uuids::uuid> transportation_ids;
    std::set<boost::uuids::uuid> contract_ids;
    for (const auto& item : items) {
        counterparty_ids.insert(item.counterparty_id);
        if (item.shipment_id.has_value())
            shipment_ids.insert(*item.shipment_id);
        if (item.transportation_id.has_value())
            transportation_ids.insert(*item.transportation_id);
        if (item.contract_id.has_value())
            contract_ids.insert(*item.contract_id);
    }
    const auto names = CounterpartyNames(deps.counterparties, counterparty_ids, session.Access);
    const auto shipments = ShipmentNumbers(deps.shipments, shipment_ids, session.Access);
    const auto containers =
        ContainerNumbers(deps.transportations, transportation_ids, session.Access);
    const auto contracts = ContractNumbers(deps.contracts, contract_ids, session.Access);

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
        row.contract_number = Label(contracts, row.contract_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows), .next_cursor = Convert(result.next_cursor)};
}
}  // namespace web_bff::views::api::v1::service_charges::registry
