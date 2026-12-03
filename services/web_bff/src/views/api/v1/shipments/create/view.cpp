#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/create/view.hpp>

namespace web_bff::views::api::v1::shipments::create {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsCreate;
    const auto result = deps.shipments.ApiV1ShipmentsCreate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response201{.shipment = Convert(result.shipment)};
}
}  // namespace web_bff::views::api::v1::shipments::create
