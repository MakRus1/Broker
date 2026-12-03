#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/proposals/suggest/requests.hpp>
#include <views/api/v1/sales/proposals/suggest/responses.hpp>

namespace web_bff::views::api::v1::sales::proposals::suggest {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::sales::proposals::suggest
