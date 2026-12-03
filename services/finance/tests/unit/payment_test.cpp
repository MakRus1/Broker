#include <domain/payment.hpp>
#include <platform/handler_error.hpp>
#include <userver/utest/utest.hpp>
#include <userver/utils/boost_uuid4.hpp>

namespace {
using finance::models::PaymentAllocation;

template <int Status> std::string PaymentErrorCode(auto&& action) {
    try {
        action();
    } catch (const platform::ApiError<Status>& error) {
        return error.Code;
    }
    return {};
}

struct Documents {
    finance::models::pg::PaymentRaw Payment;
    finance::models::pg::InvoiceRaw Invoice;
};

Documents MakeDocuments() {
    Documents result;
    result.Payment.Kind = "receipt";
    result.Payment.Currency = "RUB";
    result.Payment.OwnCompanyId = userver::utils::generators::GenerateBoostUuid();
    result.Payment.CounterpartyId = userver::utils::generators::GenerateBoostUuid();
    result.Invoice.Direction = "outgoing";
    result.Invoice.Currency = result.Payment.Currency;
    result.Invoice.OwnCompanyId = result.Payment.OwnCompanyId;
    result.Invoice.CounterpartyId = result.Payment.CounterpartyId;
    result.Invoice.TotalMinor = 1000;
    return result;
}
}  // namespace

UTEST(Payment, ReadAllocationsKeepsPaymentAmountAndUniqueInvoices) {
    const auto first = userver::utils::generators::GenerateBoostUuid();
    const auto second = userver::utils::generators::GenerateBoostUuid();
    const auto allocations = finance::domain::ReadAllocations(1000,
        {PaymentAllocation{.amount_minor = 600, .invoice_id = first},
            PaymentAllocation{.amount_minor = 400, .invoice_id = second}});
    EXPECT_EQ(allocations.size(), 2u);
    EXPECT_EQ(allocations.at(first), 600);

    EXPECT_EQ(PaymentErrorCode<400>([&] {
        finance::domain::ReadAllocations(
            1000, {PaymentAllocation{.amount_minor = 1001, .invoice_id = first}});
    }),
        "payment_overallocated");
    EXPECT_EQ(PaymentErrorCode<400>([&] {
        finance::domain::ReadAllocations(1000,
            {PaymentAllocation{.amount_minor = 100, .invoice_id = first},
                PaymentAllocation{.amount_minor = 100, .invoice_id = first}});
    }),
        "duplicate_invoice");
}

UTEST(Payment, RequireAllocatableChecksPartiesAndOutstandingAmount) {
    auto documents = MakeDocuments();
    EXPECT_NO_THROW(
        finance::domain::RequireAllocatable(documents.Payment, documents.Invoice, 700, 300));
    EXPECT_EQ(PaymentErrorCode<409>([&] {
        finance::domain::RequireAllocatable(documents.Payment, documents.Invoice, 701, 300);
    }),
        "invoice_overpaid");

    documents.Invoice.Direction = "incoming";
    EXPECT_EQ(PaymentErrorCode<400>([&] {
        finance::domain::RequireAllocatable(documents.Payment, documents.Invoice, 1, 0);
    }),
        "incompatible_invoice");
}
