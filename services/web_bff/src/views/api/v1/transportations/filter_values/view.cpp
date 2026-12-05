#include <converters/registry.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/transportations/filter_values/view.hpp>

namespace web_bff::views::api::v1::transportations::filter_values {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.logistics.ApiV1TransportationsFilterValues(
        {.body = std::move(request.body)}, session.Access);
    return ConvertFilterValues<Response200>(result);
}
}  // namespace web_bff::views::api::v1::transportations::filter_values
