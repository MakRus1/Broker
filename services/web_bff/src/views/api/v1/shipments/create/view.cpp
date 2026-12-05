#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/create/view.hpp>

namespace web_bff::views::api::v1::shipments::create {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result =
        deps.logistics.ApiV1ShipmentsCreate({.body = std::move(request.body)}, session.Access);
    return Response201{.shipment = std::move(result.shipment)};
}
}  // namespace web_bff::views::api::v1::shipments::create
