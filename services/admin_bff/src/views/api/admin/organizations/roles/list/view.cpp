#include <converters/organizations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/roles/list/view.hpp>

namespace admin_bff::views::api::admin::organizations::roles::list {
using converters::ConvertOrganizations;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::organizations::ApiAdminOrganizationsRolesList;
    const auto result = deps.organizations.ApiAdminOrganizationsRolesList(
        api::Request{.body = api::RequestBody{.organization_id = request.body.organization_id}},
        session.Access);
    return Response200{.items = ConvertOrganizations(result.items),
        .permissions = ConvertOrganizations(result.permissions)};
}
}  // namespace admin_bff::views::api::admin::organizations::roles::list
