#include <platform/browser/session.hpp>
#include <views/api/v1/shipment_items/list/view.hpp>

namespace web_bff::views::api::v1::shipment_items::list {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result =
        deps.logistics.ApiV1ShipmentItemsList({.body = std::move(request.body)}, session.Access);
    return Response200{.items = std::move(result.items),
        .plan_revision = std::move(result.plan_revision),
        .unplanned_items = std::move(result.unplanned_items)};
}
}  // namespace web_bff::views::api::v1::shipment_items::list
