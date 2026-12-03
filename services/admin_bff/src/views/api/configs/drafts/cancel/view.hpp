#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/drafts/cancel/requests.hpp>
#include <views/api/configs/drafts/cancel/responses.hpp>

namespace admin_bff::views::api::configs::drafts::cancel {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::configs::drafts::cancel
