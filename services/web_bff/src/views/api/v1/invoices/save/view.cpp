#include <converters.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/invoices/save/view.hpp>

namespace web_bff::views::api::v1::invoices::save {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1InvoicesSave({.body = Convert(request.body)}, session.Access);
    return Response200{.charges = Convert(result.charges), .invoice = Convert(result.invoice)};
}
}  // namespace web_bff::views::api::v1::invoices::save
