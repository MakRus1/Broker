#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/notifications/mark_read/requests.hpp>
#include <views/api/v1/notifications/mark_read/responses.hpp>

namespace notifications::views::api::v1::notifications::mark_read {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace notifications::views::api::v1::notifications::mark_read
