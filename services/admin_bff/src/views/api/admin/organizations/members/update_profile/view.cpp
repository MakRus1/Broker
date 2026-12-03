#include <converters/organizations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/members/update_profile/view.hpp>

namespace admin_bff::views::api::admin::organizations::members::update_profile {
using converters::Convert;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::organizations::ApiAdminOrganizationsMembersUpdateProfile;
    const auto result = deps.organizations.ApiAdminOrganizationsMembersUpdateProfile(
        api::Request{.body = {.first_name = request.body.first_name,
                         .last_name = request.body.last_name,
                         .middle_name = request.body.middle_name,
                         .organization_id = request.body.organization_id,
                         .subject = request.body.subject}},
        session.Access);
    return Response200{.member = Convert(result.member)};
}
}  // namespace admin_bff::views::api::admin::organizations::members::update_profile
