#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportation_routes/usage/requests.hpp>
#include <views/api/v1/transportation_routes/usage/responses.hpp>

namespace transportations::views::api::v1::transportation_routes::usage {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transportations::views::api::v1::transportation_routes::usage
