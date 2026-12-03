#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/get/view.hpp>

namespace web_bff::views::api::v1::shipments::get {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsGet;
    const auto result = deps.shipments.ApiV1ShipmentsGet(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.shipment = Convert(result.shipment)};
}
}  // namespace web_bff::views::api::v1::shipments::get
