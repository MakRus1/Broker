#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/list/requests.hpp>
#include <views/api/configs/list/responses.hpp>

namespace admin_bff::views::api::configs::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::configs::list
