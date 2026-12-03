#include <converters/organizations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/update/view.hpp>

namespace admin_bff::views::api::admin::organizations::update {
using converters::Convert;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::organizations::ApiAdminOrganizationsUpdate;
    const auto result = deps.organizations.ApiAdminOrganizationsUpdate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.organization = Convert(result.organization)};
}
}  // namespace admin_bff::views::api::admin::organizations::update
