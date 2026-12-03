#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/route_contexts/requests.hpp>
#include <views/api/v1/shipments/route_contexts/responses.hpp>

namespace shipments::views::api::v1::shipments::route_contexts {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace shipments::views::api::v1::shipments::route_contexts
