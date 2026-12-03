#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/current/requests.hpp>
#include <views/admin/configs/current/responses.hpp>

namespace configs::views::admin::configs::current {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace configs::views::admin::configs::current
