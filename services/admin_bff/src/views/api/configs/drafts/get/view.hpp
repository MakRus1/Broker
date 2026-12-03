#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/configs/drafts/get/requests.hpp>
#include <views/api/configs/drafts/get/responses.hpp>

namespace admin_bff::views::api::configs::drafts::get {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::configs::drafts::get
