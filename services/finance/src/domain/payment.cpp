#include <domain/payment.hpp>
#include <models/errors.hpp>
#include <stdexcept>

namespace finance::domain {
models::InvoiceDirection InvoiceDirectionFor(models::PaymentKind kind) {
    switch (kind) {
    case models::PaymentKind::Receipt:
        return models::InvoiceDirection::Outgoing;
    case models::PaymentKind::Disbursement:
        return models::InvoiceDirection::Incoming;
    }
    throw std::logic_error("Неизвестный вид платежа");
}

models::PaymentKind PaymentKindFor(models::InvoiceDirection direction) {
    return direction == models::InvoiceDirection::Outgoing ? models::PaymentKind::Receipt
                                                           : models::PaymentKind::Disbursement;
}

Allocations ReadAllocations(
    std::int64_t payment_amount_minor, const std::vector<models::PaymentAllocation>& items) {
    Allocations result;
    std::int64_t allocated = 0;
    for (const auto& item : items) {
        if (item.amount_minor > payment_amount_minor - allocated)
            throw ApiError<400>{"payment_overallocated", "Распределение превышает сумму платежа"};
        allocated += item.amount_minor;
        if (!result.emplace(item.invoice_id, item.amount_minor).second)
            throw ApiError<400>{"duplicate_invoice", "Счёт указан несколько раз"};
    }
    return result;
}

void RequireAllocatable(const models::pg::PaymentRaw& payment,
    const models::pg::InvoiceRaw& invoice, std::int64_t amount_minor,
    std::int64_t paid_by_other_payments_minor) {
    const auto kind = models::ParseEnumScalar(payment.Kind, models::PaymentKind{});
    if (invoice.Archived || invoice.Direction != models::EnumValue(InvoiceDirectionFor(kind)) ||
        invoice.Currency != payment.Currency || invoice.OwnCompanyId != payment.OwnCompanyId ||
        invoice.CounterpartyId != payment.CounterpartyId)
        throw ApiError<400>{"incompatible_invoice",
            "Выберите действующий счёт с теми же сторонами, валютой и направлением"};
    if (amount_minor > invoice.TotalMinor - paid_by_other_payments_minor)
        throw ApiError<409>{
            "invoice_overpaid", "Распределение превышает остаток счёта. Обновите данные"};
}
}  // namespace finance::domain
