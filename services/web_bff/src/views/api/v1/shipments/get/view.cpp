#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/get/view.hpp>

namespace web_bff::views::api::v1::shipments::get {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsGet;
    const auto result = deps.shipments.ApiV1ShipmentsGet(
        api::Request{.body = Convert(request.body)}, session.Access);
    // Карточка показывает клиента и получателя по названию: BFF берёт их у контрагентов.
    std::set<boost::uuids::uuid> party_ids{result.shipment.customer_id};
    if (result.shipment.recipient_id.has_value())
        party_ids.insert(*result.shipment.recipient_id);
    const auto names = CounterpartyNames(deps.counterparties, party_ids, session.Access);
    auto shipment = Convert(result.shipment);
    return Response200{.customer_name = Label(names, shipment.customer_id),
        .recipient_name = Label(names, shipment.recipient_id),
        .shipment = std::move(shipment)};
}
}  // namespace web_bff::views::api::v1::shipments::get
