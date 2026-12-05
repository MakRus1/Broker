#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportations/create/requests.hpp>
#include <views/api/v1/transportations/create/responses.hpp>

namespace logistics::views::api::v1::transportations::create {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace logistics::views::api::v1::transportations::create
