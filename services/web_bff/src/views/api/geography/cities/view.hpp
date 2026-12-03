#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/geography/cities/requests.hpp>
#include <views/api/geography/cities/responses.hpp>

namespace web_bff::views::api::geography::cities {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::geography::cities
