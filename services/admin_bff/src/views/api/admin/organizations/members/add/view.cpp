#include <converters/organizations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/members/add/view.hpp>

namespace admin_bff::views::api::admin::organizations::members::add {
using converters::Convert;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::organizations::ApiAdminOrganizationsMembersAdd;
    const auto result = deps.organizations.ApiAdminOrganizationsMembersAdd(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response201{.member = Convert(result.member)};
}
}  // namespace admin_bff::views::api::admin::organizations::members::add
