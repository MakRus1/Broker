#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/drafts/list/requests.hpp>
#include <views/admin/configs/drafts/list/responses.hpp>

namespace configs::views::admin::configs::drafts::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace configs::views::admin::configs::drafts::list
