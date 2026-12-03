#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/counterparties/set_archived/view.hpp>

namespace web_bff::views::api::v1::counterparties::set_archived {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::counterparties::ApiV1CounterpartiesSetArchived;
    const auto result = deps.counterparties.ApiV1CounterpartiesSetArchived(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.counterparty = Convert(result.counterparty)};
}
}  // namespace web_bff::views::api::v1::counterparties::set_archived
