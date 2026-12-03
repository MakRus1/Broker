#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/contacts/history/view.hpp>

namespace web_bff::views::api::v1::sales::contacts::history {
using namespace ::web_bff::converters::sales;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesContactsHistory;
    namespace api = clients::sales::ApiV1SalesContactsHistory;
    const auto result = deps.sales.ApiV1SalesContactsHistory(
        {.body = converters::ConvertHistoryRequest<api::RequestBody>(request.body)},
        session.Access);
    return Response200{
        .items = converters::ConvertHistoryEvents<::web_bff::models::HistoryEvent>(result.items)};
}
}  // namespace web_bff::views::api::v1::sales::contacts::history
