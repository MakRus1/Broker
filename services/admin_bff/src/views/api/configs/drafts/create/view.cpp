#include <converters/configs.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/drafts/create/view.hpp>

namespace admin_bff::views::api::configs::drafts::create {
using converters::ToBrowserDraft;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.config_admin.AdminConfigsDraftsCreate(
        {.body = {.config_name = std::move(request.body.config_name),
             .description = std::move(request.body.description),
             .expected_config_version = std::move(request.body.expected_config_version),
             .remove = request.body.remove,
             .source_revision = std::move(request.body.source_revision),
             .value = std::move(request.body.value)}},
        session.Access);
    return ToBrowserDraft<Response201>(result);
}
}  // namespace admin_bff::views::api::configs::drafts::create
