#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/geography/route_locations/requests.hpp>
#include <views/api/geography/route_locations/responses.hpp>

namespace web_bff::views::api::geography::route_locations {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::geography::route_locations
