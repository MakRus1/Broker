#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/update/view.hpp>

namespace web_bff::views::api::v1::transportations::update {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1TransportationsUpdate(
        {.body = std::move(request.body)}, session.Access);
    return Response200{.transportation = std::move(result.transportation)};
}
}  // namespace web_bff::views::api::v1::transportations::update
