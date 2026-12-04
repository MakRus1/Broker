#include <converters.hpp>
#include <converters/references.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/invoices/list/view.hpp>

namespace web_bff::views::api::v1::invoices::list {
using namespace ::web_bff::converters;

Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    const auto result =
        deps.finance.ApiV1InvoicesList({.body = Convert(request.body)}, session.Access);
    std::set<boost::uuids::uuid> parties;
    for (const auto& item : result.items) {
        parties.insert(item.invoice.counterparty_id);
        parties.insert(item.invoice.own_company_id);
    }
    const auto names = CounterpartyNames(deps.counterparties, parties, session.Access);

    std::vector<models::finance::InvoiceRegistryRow> rows;
    rows.reserve(result.items.size());
    for (const auto& item : result.items) {
        auto row = Convert<models::finance::InvoiceRegistryRow>(item.invoice);
        row.paid_minor = item.paid_minor;
        row.outstanding_minor = item.outstanding_minor;
        row.payment_status = models::finance::ParseEnumScalar(
            clients::finance::models::EnumValue(item.payment_status),
            models::finance::InvoicePaymentStatus{});
        row.overdue_days = item.overdue_days;
        row.counterparty_name = Label(names, row.counterparty_id);
        row.own_company_name = Label(names, row.own_company_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows),
        .next_cursor = Convert(result.next_cursor),
        .unavailable = Unavailable({{models::RegistryReference::Counterparties, &names}})};
}
}  // namespace web_bff::views::api::v1::invoices::list
