#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/cargo_suggestions/remove/view.hpp>

namespace web_bff::views::api::v1::shipments::cargo_suggestions::remove {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1ShipmentsCargoSuggestionsRemove(
        {.body = std::move(request.body)}, session.Access);
    return Response200{.deleted = std::move(result.deleted)};
}
}  // namespace web_bff::views::api::v1::shipments::cargo_suggestions::remove
