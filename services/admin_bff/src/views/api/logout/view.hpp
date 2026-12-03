#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/logout/requests.hpp>
#include <views/api/logout/responses.hpp>

namespace admin_bff::views::api::logout {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::logout
