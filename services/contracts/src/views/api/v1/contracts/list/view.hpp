#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/contracts/list/requests.hpp>
#include <views/api/v1/contracts/list/responses.hpp>

namespace contracts::views::api::v1::contracts::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace contracts::views::api::v1::contracts::list
