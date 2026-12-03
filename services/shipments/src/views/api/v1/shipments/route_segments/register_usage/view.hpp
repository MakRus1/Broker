#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/route_segments/register_usage/requests.hpp>
#include <views/api/v1/shipments/route_segments/register_usage/responses.hpp>

namespace shipments::views::api::v1::shipments::route_segments::register_usage {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace shipments::views::api::v1::shipments::route_segments::register_usage
