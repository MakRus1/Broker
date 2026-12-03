#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/organizations/membership/get/requests.hpp>
#include <views/api/organizations/membership/get/responses.hpp>

namespace organizations::views::api::organizations::membership::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace organizations::views::api::organizations::membership::get
