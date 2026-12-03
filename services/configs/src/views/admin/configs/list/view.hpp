#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/list/requests.hpp>
#include <views/admin/configs/list/responses.hpp>

namespace configs::views::admin::configs::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace configs::views::admin::configs::list
