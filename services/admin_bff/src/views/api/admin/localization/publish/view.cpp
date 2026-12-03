#include <converters/localization.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/localization/publish/view.hpp>

namespace admin_bff::views::api::admin::localization::publish {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::localization::ApiAdminLocalizationPublish;
    const api::RequestBody body{
        .organization_id = request.body.organization_id, .version = request.body.version};
    const auto result =
        deps.localization.ApiAdminLocalizationPublish(api::Request{.body = body}, session.Access);
    return converters::Convert<Response200>(result);
}
}  // namespace admin_bff::views::api::admin::localization::publish
