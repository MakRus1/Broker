#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/finance/settings/update/requests.hpp>
#include <views/api/admin/finance/settings/update/responses.hpp>

namespace admin_bff::views::api::admin::finance::settings::update {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::finance::settings::update
