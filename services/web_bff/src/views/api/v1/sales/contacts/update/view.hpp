#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/contacts/update/requests.hpp>
#include <views/api/v1/sales/contacts/update/responses.hpp>

namespace web_bff::views::api::v1::sales::contacts::update {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::sales::contacts::update
