#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/rfqs/list/view.hpp>

namespace web_bff::views::api::v1::sales::rfqs::list {
using namespace ::web_bff::converters::sales;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesRfqsList;
    namespace api = clients::sales::ApiV1SalesRfqsList;
    const auto result = deps.sales.ApiV1SalesRfqsList(
        {.body = Convert<api::RequestBody>(request.body)}, session.Access);
    return Response200{.items = Convert(result.items)};
}
}  // namespace web_bff::views::api::v1::sales::rfqs::list
