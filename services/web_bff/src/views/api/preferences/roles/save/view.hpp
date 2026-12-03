#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/preferences/roles/save/requests.hpp>
#include <views/api/preferences/roles/save/responses.hpp>

namespace web_bff::views::api::preferences::roles::save {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::preferences::roles::save
