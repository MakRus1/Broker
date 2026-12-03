#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/drafts/create/requests.hpp>
#include <views/admin/configs/drafts/create/responses.hpp>

namespace configs::views::admin::configs::drafts::create {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace configs::views::admin::configs::drafts::create
