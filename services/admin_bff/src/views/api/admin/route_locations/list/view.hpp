#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/route_locations/list/requests.hpp>
#include <views/api/admin/route_locations/list/responses.hpp>

namespace admin_bff::views::api::admin::route_locations::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::route_locations::list
