#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/roles/update/requests.hpp>
#include <views/api/admin/organizations/roles/update/responses.hpp>

namespace admin_bff::views::api::admin::organizations::roles::update {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::organizations::roles::update
