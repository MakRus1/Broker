#include <converters/configs.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/drafts/approve/view.hpp>

namespace admin_bff::views::api::configs::drafts::approve {
using converters::ToBrowserDraft;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.config_admin.AdminConfigsDraftsApprove(
        {.body = {.expected_version = std::move(request.body.expected_version),
             .id = std::move(request.body.id)}},
        session.Access);
    return ToBrowserDraft<Response200>(result);
}
}  // namespace admin_bff::views::api::configs::drafts::approve
