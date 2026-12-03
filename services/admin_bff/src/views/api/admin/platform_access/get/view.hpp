#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/platform_access/get/requests.hpp>
#include <views/api/admin/platform_access/get/responses.hpp>

namespace admin_bff::views::api::admin::platform_access::get {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::platform_access::get
