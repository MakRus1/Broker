#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipment_items/update/view.hpp>

namespace web_bff::views::api::v1::shipment_items::update {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentItemsUpdate;
    const auto result = deps.shipments.ApiV1ShipmentItemsUpdate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.item = Convert(result.item)};
}
}  // namespace web_bff::views::api::v1::shipment_items::update
