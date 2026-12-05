#include <platform/browser/session.hpp>
#include <views/api/v1/shipment_items/add/view.hpp>

namespace web_bff::views::api::v1::shipment_items::add {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result =
        deps.logistics.ApiV1ShipmentItemsAdd({.body = std::move(request.body)}, session.Access);
    return Response201{.item = std::move(result.item)};
}
}  // namespace web_bff::views::api::v1::shipment_items::add
