#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportations/list/requests.hpp>
#include <views/api/v1/transportations/list/responses.hpp>

namespace transportations::views::api::v1::transportations::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transportations::views::api::v1::transportations::list
