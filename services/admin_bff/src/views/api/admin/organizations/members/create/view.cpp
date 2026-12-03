#include <converters/organizations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/members/create/view.hpp>

namespace admin_bff::views::api::admin::organizations::members::create {
using converters::Convert;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::organizations::ApiAdminOrganizationsMembersCreate;
    const auto result = deps.organizations.ApiAdminOrganizationsMembersCreate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response201{.member = Convert(result.member)};
}
}  // namespace admin_bff::views::api::admin::organizations::members::create
