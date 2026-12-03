#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/cargo_suggestions/view.hpp>

namespace web_bff::views::api::v1::shipments::cargo_suggestions {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::shipments::ApiV1ShipmentsCargoSuggestions;
    const auto result = deps.shipments.ApiV1ShipmentsCargoSuggestions(
        api::Request{
            .body = {.customer_id = request.body.customer_id, .query = request.body.query}},
        session.Access);
    return Response200{.items = result.items};
}
}  // namespace web_bff::views::api::v1::shipments::cargo_suggestions
