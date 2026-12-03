#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/admin/contracts/numbering/update/requests.hpp>
#include <views/api/admin/contracts/numbering/update/responses.hpp>

namespace contracts::views::api::admin::contracts::numbering::update {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace contracts::views::api::admin::contracts::numbering::update
