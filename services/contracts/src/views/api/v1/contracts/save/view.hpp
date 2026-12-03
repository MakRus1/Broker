#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/contracts/save/requests.hpp>
#include <views/api/v1/contracts/save/responses.hpp>

namespace contracts::views::api::v1::contracts::save {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace contracts::views::api::v1::contracts::save
