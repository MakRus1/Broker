#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/preferences/save/requests.hpp>
#include <views/api/preferences/save/responses.hpp>

namespace web_bff::views::api::preferences::save {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::preferences::save
