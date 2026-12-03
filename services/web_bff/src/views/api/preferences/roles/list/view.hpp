#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/preferences/roles/list/requests.hpp>
#include <views/api/preferences/roles/list/responses.hpp>

namespace web_bff::views::api::preferences::roles::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::preferences::roles::list
