#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/create/requests.hpp>
#include <views/api/v1/shipments/create/responses.hpp>

namespace web_bff::views::api::v1::shipments::create {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::shipments::create
