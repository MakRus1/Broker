#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/platform/access/requests.hpp>
#include <views/api/platform/access/responses.hpp>

namespace organizations::views::api::platform::access {
class View {
  public:
    static Response Handle(Request&& request, const ::platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::platform::access
