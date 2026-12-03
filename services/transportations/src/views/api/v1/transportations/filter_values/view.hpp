#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportations/filter_values/requests.hpp>
#include <views/api/v1/transportations/filter_values/responses.hpp>

namespace transportations::views::api::v1::transportations::filter_values {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transportations::views::api::v1::transportations::filter_values
