#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/organizations/members/list/requests.hpp>
#include <views/api/admin/organizations/members/list/responses.hpp>

namespace admin_bff::views::api::admin::organizations::members::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::organizations::members::list
