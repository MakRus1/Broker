#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/invoice_candidates/requests.hpp>
#include <views/api/v1/payments/invoice_candidates/responses.hpp>

namespace web_bff::views::api::v1::payments::invoice_candidates {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::payments::invoice_candidates
