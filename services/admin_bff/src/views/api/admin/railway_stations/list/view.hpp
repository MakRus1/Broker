#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/railway_stations/list/requests.hpp>
#include <views/api/admin/railway_stations/list/responses.hpp>

namespace admin_bff::views::api::admin::railway_stations::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::railway_stations::list
