#include <converters.hpp>
#include <converters/history.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/service_charges/history/view.hpp>

namespace web_bff::views::api::v1::service_charges::history {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    clients::finance::ApiV1ServiceChargesHistory::RequestBody body{
        .before = request.body.before, .id = request.body.id, .limit = request.body.limit};
    const auto value = deps.finance.ApiV1ServiceChargesHistory({.body = body}, session.Access);
    return Response200{.items = ConvertHistoryEvents<::web_bff::models::HistoryEvent>(value.items)};
}
}  // namespace web_bff::views::api::v1::service_charges::history
