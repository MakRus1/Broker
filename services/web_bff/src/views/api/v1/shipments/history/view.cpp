#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/history/view.hpp>

namespace web_bff::views::api::v1::shipments::history {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsHistory;
    const auto result = deps.shipments.ApiV1ShipmentsHistory(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{
        .items = ConvertHistoryEvents<::web_bff::models::HistoryEvent>(result.items)};
}
}  // namespace web_bff::views::api::v1::shipments::history
