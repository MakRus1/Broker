#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/proposals/save/view.hpp>

namespace web_bff::views::api::v1::sales::proposals::save {
using namespace ::web_bff::converters::sales;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesProposalsSave;
    namespace api = clients::sales::ApiV1SalesProposalsSave;
    const auto result = deps.sales.ApiV1SalesProposalsSave(
        {.body = Convert<api::RequestBody>(request.body)}, session.Access);
    return Response200{.item = Convert(result.item)};
}
}  // namespace web_bff::views::api::v1::sales::proposals::save
