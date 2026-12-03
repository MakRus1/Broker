#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/organizations/me/requests.hpp>
#include <views/api/organizations/me/responses.hpp>

namespace admin_bff::views::api::organizations::me {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::organizations::me
