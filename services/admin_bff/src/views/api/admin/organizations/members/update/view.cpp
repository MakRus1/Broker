#include <converters/organizations.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/members/update/view.hpp>

namespace admin_bff::views::api::admin::organizations::members::update {
using converters::Convert;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::organizations::ApiAdminOrganizationsMembersUpdate;
    const auto result = deps.organizations.ApiAdminOrganizationsMembersUpdate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.member = Convert(result.member)};
}
}  // namespace admin_bff::views::api::admin::organizations::members::update
