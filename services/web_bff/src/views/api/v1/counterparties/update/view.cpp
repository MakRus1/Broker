#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/counterparties/update/view.hpp>

namespace web_bff::views::api::v1::counterparties::update {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::counterparties::ApiV1CounterpartiesUpdate;
    const auto result = deps.counterparties.ApiV1CounterpartiesUpdate(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.counterparty = Convert(result.counterparty)};
}
}  // namespace web_bff::views::api::v1::counterparties::update
