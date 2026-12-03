#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/financial_labels/list/requests.hpp>
#include <views/api/v1/financial_labels/list/responses.hpp>

namespace web_bff::views::api::v1::financial_labels::list {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::financial_labels::list
