#include <platform/browser/session.hpp>
#include <views/api/admin/shipments/settings/update/view.hpp>

namespace admin_bff::views::api::admin::shipments::settings::update {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto& body = request.body;
    auto result = deps.logistics.ApiAdminShipmentsSettingsUpdate(
        {.body = {.expected_revision = body.expected_revision,
             .organization_id = body.organization_id,
             .rules = std::move(body.rules)}},
        session.Access);
    return Response200{.allowed_route_types = std::move(result.allowed_route_types),
        .planned_containers_allowed = result.planned_containers_allowed,
        .revision = result.revision,
        .rules = std::move(result.rules)};
}
}  // namespace admin_bff::views::api::admin::shipments::settings::update
