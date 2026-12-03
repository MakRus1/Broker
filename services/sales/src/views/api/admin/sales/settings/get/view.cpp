#include <components/settings.hpp>
#include <platform/auth/identity.hpp>
#include <platform/auth/organization_admin.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <views/api/admin/sales/settings/get/view.hpp>

namespace sales::views::api::admin::sales::settings::get {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) try {
    platform::auth::RequireOrganizationAdministrator(
        deps.organizations, caller, request.body.organization_id);

    const auto result = deps.settings->GetSettings(request.body.organization_id);
    return Response200{.inquiry_number_template = result.inquiry_number_template,
        .reset_number_yearly = result.reset_number_yearly,
        .revision = result.revision,
        .stages = result.stages};
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"reference_forbidden", "Нет доступа к связанным данным"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{
        "reference_not_found", "Связанный объект не найден в организации"};
}

}  // namespace sales::views::api::admin::sales::settings::get
