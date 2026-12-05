#include <platform/browser/session.hpp>
#include <views/api/admin/shipments/settings/get/view.hpp>

namespace admin_bff::views::api::admin::shipments::settings::get {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiAdminShipmentsSettingsGet(
        {.body = {.organization_id = request.body.organization_id}}, session.Access);
    return Response200{.allowed_route_types = std::move(result.allowed_route_types),
        .planned_containers_allowed = result.planned_containers_allowed,
        .revision = result.revision,
        .rules = std::move(result.rules)};
}
}  // namespace admin_bff::views::api::admin::shipments::settings::get
