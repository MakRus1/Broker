#include <converters/registry.hpp>
#include <converters/sales.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/inquiries/filter_values/view.hpp>

namespace web_bff::views::api::v1::sales::inquiries::filter_values {
using namespace ::web_bff::converters::sales;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    namespace api = clients::sales::ApiV1SalesInquiriesFilterValues;
    const auto result = deps.sales.ApiV1SalesInquiriesFilterValues(
        {.body = Convert<api::RequestBody>(request.body)}, session.Access);
    return converters::ConvertFilterValues<Response200>(result);
}
}  // namespace web_bff::views::api::v1::sales::inquiries::filter_values
