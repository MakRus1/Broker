#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/railway_stations/list/requests.hpp>
#include <views/api/admin/railway_stations/list/responses.hpp>

namespace transport_locations::views::api::admin::railway_stations::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transport_locations::views::api::admin::railway_stations::list
