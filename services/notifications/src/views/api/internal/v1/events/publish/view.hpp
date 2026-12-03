#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/v1/events/publish/requests.hpp>
#include <views/api/internal/v1/events/publish/responses.hpp>

namespace notifications::views::api::internal::v1::events::publish {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace notifications::views::api::internal::v1::events::publish
