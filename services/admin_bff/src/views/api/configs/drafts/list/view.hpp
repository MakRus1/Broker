#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/drafts/list/requests.hpp>
#include <views/api/configs/drafts/list/responses.hpp>

namespace admin_bff::views::api::configs::drafts::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::configs::drafts::list
