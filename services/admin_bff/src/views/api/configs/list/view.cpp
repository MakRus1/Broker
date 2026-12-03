#include <converters/configs.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/list/view.hpp>

namespace admin_bff::views::api::configs::list {
using converters::ConvertCatalog;

Response View::Handle(Request&&, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.config_admin.AdminConfigsList({}, session.Access);
    Response200 response;
    response.items = ConvertCatalog<decltype(response.items)::value_type>(result.items);
    return response;
}
}  // namespace admin_bff::views::api::configs::list
