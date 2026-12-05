#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/history/view.hpp>

namespace web_bff::views::api::v1::transportations::history {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.logistics.ApiV1TransportationsHistory(
        {.body = std::move(request.body)}, session.Access);
    return Response200{.items = std::move(result.items)};
}
}  // namespace web_bff::views::api::v1::transportations::history
