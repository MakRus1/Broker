#include <converters.hpp>
#include <converters/registry.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/payments/filter_values/view.hpp>

namespace web_bff::views::api::v1::payments::filter_values {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1PaymentsFilterValues({.body = Convert(request.body)}, session.Access);
    return ConvertFilterValues<Response200>(result);
}
}  // namespace web_bff::views::api::v1::payments::filter_values
