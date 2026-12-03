#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/contracts/numbering/get/requests.hpp>
#include <views/api/admin/contracts/numbering/get/responses.hpp>

namespace contracts::views::api::admin::contracts::numbering::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace contracts::views::api::admin::contracts::numbering::get
