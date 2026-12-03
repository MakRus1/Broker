#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/geography/railway_stations/requests.hpp>
#include <views/api/geography/railway_stations/responses.hpp>

namespace web_bff::views::api::geography::railway_stations {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::geography::railway_stations
