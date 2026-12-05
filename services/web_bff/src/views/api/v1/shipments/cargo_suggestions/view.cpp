#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/cargo_suggestions/view.hpp>

namespace web_bff::views::api::v1::shipments::cargo_suggestions {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1ShipmentsCargoSuggestions(
        {.body = std::move(request.body)}, session.Access);
    return Response200{.items = std::move(result.items)};
}
}  // namespace web_bff::views::api::v1::shipments::cargo_suggestions
