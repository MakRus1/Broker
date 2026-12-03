#include <domain/payment.hpp>
#include <platform/handler_error.hpp>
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
            throw platform::ApiError<400>{
                "payment_overallocated", "Распределение превышает сумму платежа"};
        allocated += item.amount_minor;
        if (!result.emplace(item.invoice_id, item.amount_minor).second)
            throw platform::ApiError<400>{"duplicate_invoice", "Счёт указан несколько раз"};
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
        throw platform::ApiError<400>{"incompatible_invoice",
            "Выберите действующий счёт с теми же сторонами, валютой и направлением"};
    if (amount_minor > invoice.TotalMinor - paid_by_other_payments_minor)
        throw platform::ApiError<409>{
            "invoice_overpaid", "Распределение превышает остаток счёта. Обновите данные"};
}

Allocations EffectiveAllocations(const models::PaymentDetails& payment) {
    Allocations result;
    if (!payment.payment.archived)
        for (const auto& allocation : payment.allocations)
            result.emplace(allocation.invoice_id, allocation.amount_minor);
    return result;
}

std::vector<boost::uuids::uuid> ChangedInvoices(
    const Allocations& before, const Allocations& after) {
    std::vector<boost::uuids::uuid> result;
    for (const auto& [id, amount] : before)
        if (const auto found = after.find(id); found == after.end() || found->second != amount)
            result.push_back(id);
    for (const auto& [id, amount] : after)
        if (!before.contains(id))
            result.push_back(id);
    return result;
}
}  // namespace finance::domain
