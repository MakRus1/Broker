#include <platform/browser/session.hpp>
#include <views/api/v1/shipment_items/update/view.hpp>

namespace web_bff::views::api::v1::shipment_items::update {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result =
        deps.logistics.ApiV1ShipmentItemsUpdate({.body = std::move(request.body)}, session.Access);
    return Response200{.item = std::move(result.item)};
}
}  // namespace web_bff::views::api::v1::shipment_items::update
