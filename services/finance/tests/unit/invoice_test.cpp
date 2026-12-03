#include <domain/invoice.hpp>
#include <platform/handler_error.hpp>
#include <userver/utest/utest.hpp>
#include <userver/utils/boost_uuid4.hpp>

namespace {
using finance::domain::Invoice;
using finance::models::pg::InvoiceRaw;
using finance::models::pg::ServiceChargeRaw;

Invoice MakeInvoice() {
    InvoiceRaw row;
    row.Id = userver::utils::generators::GenerateBoostUuid();
    row.Direction = "outgoing";
    row.CounterpartyId = userver::utils::generators::GenerateBoostUuid();
    row.Currency = "RUB";
    row.Revision = 3;
    Invoice invoice;
    invoice.Row = row;
    invoice.StoredRevision = row.Revision;
    return invoice;
}

ServiceChargeRaw MakeCharge(const Invoice& invoice, std::int64_t net, std::int64_t vat) {
    ServiceChargeRaw charge;
    charge.Id = userver::utils::generators::GenerateBoostUuid();
    charge.Direction = "income";
    charge.CounterpartyId = invoice.Row.CounterpartyId;
    charge.InvoiceCurrency = invoice.Row.Currency;
    charge.InvoiceNetMinor = net;
    charge.InvoiceVatMinor = vat;
    charge.InvoiceTotalMinor = net + vat;
    return charge;
}

template <int Status> std::string ErrorCode(auto&& action) {
    try {
        action();
    } catch (const platform::ApiError<Status>& error) {
        return error.Code;
    }
    return {};
}
}  // namespace

UTEST(Invoice, IncludeRecalculatesAmountsAndBumpsRevision) {
    auto invoice = MakeInvoice();
    invoice.Include(MakeCharge(invoice, 1000, 200), 3);
    invoice.Include(MakeCharge(invoice, 500, 0), 4);

    EXPECT_EQ(invoice.Charges.size(), 2u);
    EXPECT_LT(invoice.Charges.front().Id, invoice.Charges.back().Id);
    EXPECT_EQ(invoice.Row.NetMinor, 1500);
    EXPECT_EQ(invoice.Row.VatMinor, 200);
    EXPECT_EQ(invoice.Row.TotalMinor, 1700);
    EXPECT_EQ(invoice.Row.Revision, 5);
    EXPECT_EQ(invoice.StoredRevision, 3);
}

UTEST(Invoice, IncludeRejectsStaleRevisionArchivedInvoiceAndForeignCharge) {
    auto invoice = MakeInvoice();
    const auto charge = MakeCharge(invoice, 100, 0);
    EXPECT_EQ(ErrorCode<409>([&] { invoice.Include(charge, 2); }), "revision_conflict");

    auto foreign = charge;
    foreign.InvoiceCurrency = "USD";
    EXPECT_EQ(ErrorCode<400>([&] { invoice.Include(foreign, 3); }), "wrong_service_charge");

    invoice.Row.Archived = true;
    EXPECT_EQ(ErrorCode<409>([&] { invoice.Include(charge, 3); }), "archived_invoice");
}

UTEST(Invoice, IncludeKeepsLimitOfServiceCharges) {
    auto invoice = MakeInvoice();
    invoice.Charges.resize(finance::domain::kMaxInvoiceServiceCharges);
    EXPECT_EQ(ErrorCode<400>([&] { invoice.Include(MakeCharge(invoice, 1, 0), 3); }),
        "too_many_service_charges");
}

UTEST(Invoice, ReplaceAndRemoveRecalculateAmounts) {
    auto invoice = MakeInvoice();
    auto first = MakeCharge(invoice, 1000, 0);
    const auto second = MakeCharge(invoice, 300, 0);
    invoice.SetCharges({first, second});
    EXPECT_EQ(invoice.Row.TotalMinor, 1300);

    first.InvoiceNetMinor = 700;
    first.InvoiceTotalMinor = 700;
    invoice.Replace(first);
    EXPECT_EQ(invoice.Row.TotalMinor, 1000);
    EXPECT_EQ(invoice.Row.Revision, 4);

    invoice.Remove(second.Id);
    EXPECT_EQ(invoice.Charges.size(), 1u);
    EXPECT_EQ(invoice.Row.TotalMinor, 700);
    EXPECT_EQ(invoice.Row.Revision, 5);
}

UTEST(Invoice, PaidInvoiceIsReadOnly) {
    auto invoice = MakeInvoice();
    EXPECT_NO_THROW(invoice.RequireUnpaid());
    invoice.PaidMinor = 1;
    EXPECT_EQ(ErrorCode<409>([&] { invoice.RequireUnpaid(); }), "invoice_paid_readonly");
}
