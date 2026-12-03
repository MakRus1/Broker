#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/drafts/edit/requests.hpp>
#include <views/admin/configs/drafts/edit/responses.hpp>

namespace configs::views::admin::configs::drafts::edit {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace configs::views::admin::configs::drafts::edit
