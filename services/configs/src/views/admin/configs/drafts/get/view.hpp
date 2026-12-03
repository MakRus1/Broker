#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/drafts/get/requests.hpp>
#include <views/admin/configs/drafts/get/responses.hpp>

namespace configs::views::admin::configs::drafts::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace configs::views::admin::configs::drafts::get
