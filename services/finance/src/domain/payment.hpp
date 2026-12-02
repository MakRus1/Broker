#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <map>
#include <models/pg/invoice_raw.hpp>
#include <models/pg/payment_raw.hpp>
#include <openapi/models.hpp>
#include <vector>

namespace finance::domain {
// Распределение платежа: счёт → сумма.
using Allocations = std::map<boost::uuids::uuid, std::int64_t>;

// Поступление гасит исходящие счета, выплата — входящие.
models::InvoiceDirection InvoiceDirectionFor(models::PaymentKind kind);
models::PaymentKind PaymentKindFor(models::InvoiceDirection direction);

// Распределение из формы: счета не повторяются, сумма не больше суммы платежа.
Allocations ReadAllocations(
    std::int64_t payment_amount_minor, const std::vector<models::PaymentAllocation>& items);

// Сколько платёж действительно оплачивает по каждому счёту: архивный платёж не оплачивает
// ничего.
Allocations EffectiveAllocations(const models::PaymentDetails& payment);
// Счета, оплата которых платежом изменилась: изменение платежа попадает в их историю.
std::vector<boost::uuids::uuid> ChangedInvoices(
    const Allocations& before, const Allocations& after);

// На счёт можно распределить сумму: он действующий, с теми же сторонами, валютой
// и направлением, а сумма не больше остатка после других платежей.
void RequireAllocatable(const models::pg::PaymentRaw& payment,
    const models::pg::InvoiceRaw& invoice, std::int64_t amount_minor,
    std::int64_t paid_by_other_payments_minor);
}  // namespace finance::domain
