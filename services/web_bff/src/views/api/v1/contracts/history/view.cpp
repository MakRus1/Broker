#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/contracts/history/view.hpp>

namespace web_bff::views::api::v1::contracts::history {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    const auto& session = platform::browser::GetBrowserSession(context);
    namespace api = clients::contracts::ApiV1ContractsHistory;
    const auto result = deps.contracts.ApiV1ContractsHistory(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.items = Convert(result.items)};
}
}  // namespace web_bff::views::api::v1::contracts::history
