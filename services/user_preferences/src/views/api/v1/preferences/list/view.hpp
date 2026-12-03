#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/preferences/list/requests.hpp>
#include <views/api/v1/preferences/list/responses.hpp>

namespace user_preferences::views::api::v1::preferences::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace user_preferences::views::api::v1::preferences::list
