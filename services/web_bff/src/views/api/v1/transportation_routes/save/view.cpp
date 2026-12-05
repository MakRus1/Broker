#include <platform/browser/session.hpp>
#include <views/api/v1/transportation_routes/save/view.hpp>

namespace web_bff::views::api::v1::transportation_routes::save {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1TransportationRoutesSave(
        {.body = std::move(request.body)}, session.Access);
    return Response200{.transportation = std::move(result.transportation)};
}
}  // namespace web_bff::views::api::v1::transportation_routes::save
