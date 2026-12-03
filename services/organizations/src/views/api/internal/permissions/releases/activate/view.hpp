#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/permissions/releases/activate/requests.hpp>
#include <views/api/internal/permissions/releases/activate/responses.hpp>

namespace organizations::views::api::internal::permissions::releases::activate {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::internal::permissions::releases::activate
