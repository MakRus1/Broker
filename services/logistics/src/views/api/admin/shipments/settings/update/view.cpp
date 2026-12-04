#include <clients/organizations.hpp>
#include <components/settings.hpp>
#include <utility>
#include <views/api/admin/shipments/settings/update/view.hpp>

namespace logistics::views::api::admin::shipments::settings::update {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    clients::organizations::RequireOrganizationAdministrator(
        deps.organizations, caller, request.body.organization_id);

    const auto organization = request.body.organization_id;
    auto result = deps.settings->SaveBusinessSettings(
        organization, caller.User(), request.body.rules, request.body.expected_revision);
    return Response200{.allowed_route_types = std::move(result.allowed_route_types),
        .planned_containers_allowed = std::move(result.planned_containers_allowed),
        .revision = std::move(result.revision),
        .rules = std::move(result.rules)};
}
}  // namespace logistics::views::api::admin::shipments::settings::update
