#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/list/view.hpp>

namespace web_bff::views::api::v1::shipments::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsList;
    const auto result = deps.shipments.ApiV1ShipmentsList(
        api::Request{.body = Convert(request.body)}, session.Access);
    return Response200{.items = Convert(result.items), .next_cursor = Convert(result.next_cursor)};
}
}  // namespace web_bff::views::api::v1::shipments::list
