#include <converters/items.hpp>
#include <converters/sales_common.hpp>
#include <converters/sales_rfqs.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/sales/proposals/suggest/view.hpp>

namespace web_bff::views::api::v1::sales::proposals::suggest {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result = deps.sales.ApiV1SalesProposalsSuggest(
        {.body = {.calculation_date = request.body.calculation_date,
             .inquiry_id = request.body.inquiry_id,
             .strategy = converters::sales::Convert(request.body.strategy)}},
        session.Access);
    const auto convert = [](const auto& item) { return converters::sales::Convert(item); };
    return Response200{.gaps = converters::ConvertItems(result.gaps, convert),
        .items = converters::ConvertItems(result.items, convert),
        .prices = converters::ConvertItems(result.prices, convert),
        .rates = converters::ConvertItems(result.rates, convert),
        .reporting_currency = result.reporting_currency,
        .selected = converters::ConvertItems(result.selected, convert)};
}
}  // namespace web_bff::views::api::v1::sales::proposals::suggest
