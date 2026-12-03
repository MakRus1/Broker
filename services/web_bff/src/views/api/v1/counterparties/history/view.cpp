#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/counterparties/history/view.hpp>

namespace web_bff::views::api::v1::counterparties::history {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::counterparties::ApiV1CounterpartiesHistory;
    const auto result = deps.counterparties.ApiV1CounterpartiesHistory(
        api::Request{.body = ConvertHistoryRequest<api::RequestBody>(request.body)},
        session.Access);
    return Response200{
        .items = ConvertHistoryEvents<::web_bff::models::HistoryEvent>(result.items)};
}
}  // namespace web_bff::views::api::v1::counterparties::history
