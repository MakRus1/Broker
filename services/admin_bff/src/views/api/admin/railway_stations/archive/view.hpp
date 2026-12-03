#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/railway_stations/archive/requests.hpp>
#include <views/api/admin/railway_stations/archive/responses.hpp>

namespace admin_bff::views::api::admin::railway_stations::archive {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::railway_stations::archive
