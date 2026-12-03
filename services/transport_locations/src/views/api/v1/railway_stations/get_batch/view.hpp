#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/railway_stations/get_batch/requests.hpp>
#include <views/api/v1/railway_stations/get_batch/responses.hpp>

namespace transport_locations::views::api::v1::railway_stations::get_batch {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transport_locations::views::api::v1::railway_stations::get_batch
