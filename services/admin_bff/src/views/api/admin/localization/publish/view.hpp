#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/localization/publish/requests.hpp>
#include <views/api/admin/localization/publish/responses.hpp>

namespace admin_bff::views::api::admin::localization::publish {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::localization::publish
