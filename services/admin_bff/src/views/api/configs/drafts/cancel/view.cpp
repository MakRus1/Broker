#include <converters/configs.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/drafts/cancel/view.hpp>

namespace admin_bff::views::api::configs::drafts::cancel {
using converters::ToBrowserDraft;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.config_admin.AdminConfigsDraftsCancel(
        {.body = {.expected_version = std::move(request.body.expected_version),
             .id = std::move(request.body.id)}},
        session.Access);
    return ToBrowserDraft<Response200>(result);
}
}  // namespace admin_bff::views::api::configs::drafts::cancel
