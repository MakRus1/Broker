#include <converters.hpp>
#include <converters/history.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/invoices/history/view.hpp>

namespace web_bff::views::api::v1::invoices::history {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    clients::finance::ApiV1InvoicesHistory::RequestBody body{
        .before = request.body.before, .id = request.body.id, .limit = request.body.limit};
    const auto value = deps.finance.ApiV1InvoicesHistory({.body = body}, session.Access);
    return Response200{.items = ConvertHistoryEvents<::web_bff::models::HistoryEvent>(value.items)};
}
}  // namespace web_bff::views::api::v1::invoices::history
