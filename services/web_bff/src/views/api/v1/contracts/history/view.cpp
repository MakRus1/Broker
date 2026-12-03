#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/contracts/history/view.hpp>

namespace web_bff::views::api::v1::contracts::history {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::contracts::ApiV1ContractsHistory;
    const auto result = deps.contracts.ApiV1ContractsHistory(
        api::Request{.body = ConvertHistoryRequest<api::RequestBody>(request.body)},
        session.Access);
    return Response200{
        .items = ConvertHistoryEvents<::web_bff::models::HistoryEvent>(result.items)};
}
}  // namespace web_bff::views::api::v1::contracts::history
