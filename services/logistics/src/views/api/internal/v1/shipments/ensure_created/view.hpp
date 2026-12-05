#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/v1/shipments/ensure_created/requests.hpp>
#include <views/api/internal/v1/shipments/ensure_created/responses.hpp>

namespace logistics::views::api::internal::v1::shipments::ensure_created {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace logistics::views::api::internal::v1::shipments::ensure_created
