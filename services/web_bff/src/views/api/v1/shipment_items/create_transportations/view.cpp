#include <platform/browser/session.hpp>
#include <views/api/v1/shipment_items/create_transportations/view.hpp>

namespace web_bff::views::api::v1::shipment_items::create_transportations {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1ShipmentItemsCreateTransportations(
        {.body = std::move(request.body)}, session.Access);
    return Response201{
        .item = std::move(result.item), .transportation_ids = std::move(result.transportation_ids)};
}
}  // namespace web_bff::views::api::v1::shipment_items::create_transportations
