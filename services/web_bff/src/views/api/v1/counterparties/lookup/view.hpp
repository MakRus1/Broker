#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/counterparties/lookup/requests.hpp>
#include <views/api/v1/counterparties/lookup/responses.hpp>

namespace web_bff::views::api::v1::counterparties::lookup {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::counterparties::lookup
