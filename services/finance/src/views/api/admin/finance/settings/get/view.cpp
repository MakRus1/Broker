#include <components/settings.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <platform/auth/organization_admin.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <utility>
#include <views/api/admin/finance/settings/get/view.hpp>

namespace finance::views::api::admin::finance::settings::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    try {
        platform::auth::RequireOrganizationAdministrator(
            deps.organizations, caller, request.body.organization_id);
    } catch (const platform::http::ErrorByStatus<403>&) {
        throw platform::ApiError<403>{"forbidden", "Нет права управления организацией"};
    } catch (const platform::http::ErrorByStatus<404>&) {
        throw platform::ApiError<404>{"organization_not_found", "Организация не найдена"};
    }

    auto result = deps.settings->GetSettings(request.body.organization_id);

    return Response200{.incoming_number_template = std::move(result.incoming_number_template),
        .outgoing_number_template = std::move(result.outgoing_number_template),
        .reporting_currency = std::move(result.reporting_currency),
        .reset_numbers_yearly = std::move(result.reset_numbers_yearly),
        .revision = std::move(result.revision)};
}
}  // namespace finance::views::api::admin::finance::settings::get
