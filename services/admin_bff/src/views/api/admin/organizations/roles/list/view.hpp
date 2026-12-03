#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/roles/list/requests.hpp>
#include <views/api/admin/organizations/roles/list/responses.hpp>

namespace admin_bff::views::api::admin::organizations::roles::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::organizations::roles::list
