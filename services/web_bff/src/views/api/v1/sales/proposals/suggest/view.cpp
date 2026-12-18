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
    return Response200{.gaps = converters::sales::ConvertRfqItems(result.gaps),
        .items = converters::sales::ConvertRfqItems(result.items),
        .prices = converters::sales::ConvertRfqItems(result.prices),
        .rates = converters::sales::ConvertRfqItems(result.rates),
        .reporting_currency = result.reporting_currency,
        .selected = converters::sales::ConvertRfqItems(result.selected)};
}
}  // namespace web_bff::views::api::v1::sales::proposals::suggest
