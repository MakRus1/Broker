#include <platform/browser/session.hpp>
#include <views/api/v1/shipments/dictionaries/view.hpp>

namespace web_bff::views::api::v1::shipments::dictionaries {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1ShipmentsDictionaries(
        {.body = std::move(request.body)}, session.Access);
    return Response200{.carriage_terms = std::move(result.carriage_terms),
        .incoterms = std::move(result.incoterms),
        .loading = std::move(result.loading),
        .route_types = std::move(result.route_types)};
}
}  // namespace web_bff::views::api::v1::shipments::dictionaries
