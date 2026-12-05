#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/permissions/catalog/sync/requests.hpp>
#include <views/api/internal/permissions/catalog/sync/responses.hpp>

namespace organizations::views::api::internal::permissions::catalog::sync {
class View {
  public:
    static Response Handle(Request&& request, const ::platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::internal::permissions::catalog::sync
