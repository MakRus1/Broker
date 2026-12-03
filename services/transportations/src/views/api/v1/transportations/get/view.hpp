#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/transportations/get/requests.hpp>
#include <views/api/v1/transportations/get/responses.hpp>

namespace transportations::views::api::v1::transportations::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace transportations::views::api::v1::transportations::get
