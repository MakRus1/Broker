#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/settings/view.hpp>

namespace web_bff::views::api::v1::shipments::settings {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result =
        deps.logistics.ApiV1ShipmentsSettings({.body = std::move(request.body)}, session.Access);
    return Response200{.customer_logist = std::move(result.customer_logist),
        .number_template = std::move(result.number_template),
        .planned_containers = std::move(result.planned_containers),
        .reset_number_yearly = std::move(result.reset_number_yearly),
        .route_types = std::move(result.route_types),
        .statuses = std::move(result.statuses)};
}
}  // namespace web_bff::views::api::v1::shipments::settings
