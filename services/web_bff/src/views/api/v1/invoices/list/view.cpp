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
    std::set<boost::uuids::uuid> counterparty_ids;
    std::set<boost::uuids::uuid> own_company_ids;
    for (const auto& item : result.items) {
        counterparty_ids.insert(item.invoice.counterparty_id);
        own_company_ids.insert(item.invoice.own_company_id);
    }
    const auto counterparties =
        CounterpartyNames(deps.counterparties, counterparty_ids, session.Access);
    const auto own_companies =
        CounterpartyNames(deps.counterparties, own_company_ids, session.Access);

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
        row.counterparty_name = Label(counterparties, row.counterparty_id);
        row.own_company_name = Label(own_companies, row.own_company_id);
        rows.push_back(std::move(row));
    }
    return Response200{.items = std::move(rows), .next_cursor = Convert(result.next_cursor)};
}
}  // namespace web_bff::views::api::v1::invoices::list
