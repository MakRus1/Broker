#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/cargo_suggestions/requests.hpp>
#include <views/api/v1/shipments/cargo_suggestions/responses.hpp>

namespace web_bff::views::api::v1::shipments::cargo_suggestions {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::shipments::cargo_suggestions
