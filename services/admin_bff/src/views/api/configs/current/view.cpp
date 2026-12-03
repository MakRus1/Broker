#include <platform/browser/session.hpp>
#include <views/api/configs/current/view.hpp>

namespace admin_bff::views::api::configs::current {

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.config_admin.AdminConfigsCurrent(
        {.body = {.config_name = std::move(request.body.config_name)}}, session.Access);
    return Response200{.active_draft_id = result.active_draft_id,
        .allow_self_approval = result.allow_self_approval,
        .config_name = result.config_name,
        .value = result.value,
        .version = result.version};
}
}  // namespace admin_bff::views::api::configs::current
