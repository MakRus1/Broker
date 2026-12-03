#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/admin/contracts/numbering/update/requests.hpp>
#include <views/api/admin/contracts/numbering/update/responses.hpp>

namespace admin_bff::views::api::admin::contracts::numbering::update {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace admin_bff::views::api::admin::contracts::numbering::update
