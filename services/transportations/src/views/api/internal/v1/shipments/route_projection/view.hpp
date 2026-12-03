#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/v1/shipments/route_projection/requests.hpp>
#include <views/api/internal/v1/shipments/route_projection/responses.hpp>

namespace transportations::views::api::internal::v1::shipments::route_projection {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transportations::views::api::internal::v1::shipments::route_projection
