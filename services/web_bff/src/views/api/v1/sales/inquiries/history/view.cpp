#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/inquiries/history/view.hpp>

namespace web_bff::views::api::v1::sales::inquiries::history {
using namespace ::web_bff::converters::sales;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesInquiriesHistory;
    namespace api = clients::sales::ApiV1SalesInquiriesHistory;
    const auto result = deps.sales.ApiV1SalesInquiriesHistory(
        {.body = converters::ConvertHistoryRequest<api::RequestBody>(request.body)},
        session.Access);
    return Response200{
        .items = converters::ConvertHistoryEvents<::web_bff::models::HistoryEvent>(result.items)};
}
}  // namespace web_bff::views::api::v1::sales::inquiries::history
