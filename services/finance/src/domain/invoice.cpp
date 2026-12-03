#include <algorithm>
#include <domain/invoice.hpp>
#include <iterator>
#include <limits>
#include <platform/handler_error.hpp>
#include <stdexcept>

namespace finance::domain {
namespace {
constexpr auto kMaxRevision = std::numeric_limits<std::int64_t>::max();

void Recalculate(Invoice& invoice) {
    auto& row = invoice.Row;
    row.NetMinor = 0;
    row.VatMinor = 0;
    row.TotalMinor = 0;
    for (const auto& charge : invoice.Charges) {
        row.NetMinor += charge.InvoiceNetMinor;
        row.VatMinor += charge.InvoiceVatMinor;
        row.TotalMinor += charge.InvoiceTotalMinor;
    }
}

void SortCharges(Invoice& invoice) {
    std::sort(invoice.Charges.begin(), invoice.Charges.end(),
        [](const auto& left, const auto& right) { return left.Id < right.Id; });
}
}  // namespace

models::ServiceChargeDirection ServiceChargeDirectionFor(models::InvoiceDirection direction) {
    switch (direction) {
    case models::InvoiceDirection::Outgoing:
        return models::ServiceChargeDirection::Income;
    case models::InvoiceDirection::Incoming:
        return models::ServiceChargeDirection::Expense;
    }
    throw std::logic_error("Неизвестное направление счёта");
}

void RequireMatches(
    const models::pg::InvoiceRaw& invoice, const models::pg::ServiceChargeRaw& charge) {
    const auto direction = models::ParseEnumScalar(invoice.Direction, models::InvoiceDirection{});
    const auto charge_direction =
        models::ParseEnumScalar(charge.Direction, models::ServiceChargeDirection{});
    if (charge.Archived || charge_direction != ServiceChargeDirectionFor(direction) ||
        charge.CounterpartyId != invoice.CounterpartyId ||
        charge.InvoiceCurrency != invoice.Currency || charge.ContractId != invoice.ContractId)
        throw platform::ApiError<400>{"wrong_service_charge",
            "Услуга не соответствует сторонам, договору, валюте или направлению счёта"};
}

void Invoice::SetCharges(std::vector<models::pg::ServiceChargeRaw> charges) {
    for (const auto& charge : charges)
        RequireMatches(Row, charge);
    Charges = std::move(charges);
    SortCharges(*this);
    Recalculate(*this);
}

void Invoice::Include(const models::pg::ServiceChargeRaw& charge, std::int64_t expected_revision) {
    if (Row.Archived)
        throw platform::ApiError<409>{"archived_invoice", "Выберите действующий счёт"};
    if (Row.Revision != expected_revision || Row.Revision == kMaxRevision)
        throw platform::ApiError<409>{"revision_conflict", "Счёт изменён. Обновите список"};
    if (Charges.size() >= kMaxInvoiceServiceCharges)
        throw platform::ApiError<400>{
            "too_many_service_charges", "В одном счёте может быть не больше 500 услуг"};
    RequireMatches(Row, charge);
    Charges.push_back(charge);
    SortCharges(*this);
    Recalculate(*this);
    ++Row.Revision;
}

void Invoice::Replace(const models::pg::ServiceChargeRaw& charge) {
    if (Row.Revision == kMaxRevision)
        throw platform::ApiError<409>{"invalid_revision", "Достигнут предел редакций счёта"};
    if (charge.Archived)
        throw platform::ApiError<409>{
            "service_charge_invoiced", "Сначала исключите услугу из счёта, затем архивируйте"};
    RequireMatches(Row, charge);
    for (auto& current : Charges) {
        if (current.Id == charge.Id)
            current = charge;
    }
    Recalculate(*this);
    ++Row.Revision;
}

void Invoice::Remove(const boost::uuids::uuid& service_charge_id) {
    if (Row.Archived || Row.Revision == kMaxRevision)
        throw platform::ApiError<409>{"invoice_unavailable", "Счёт недоступен для изменения"};
    std::erase_if(Charges, [&](const auto& charge) { return charge.Id == service_charge_id; });
    Recalculate(*this);
    ++Row.Revision;
}

void Invoice::RequireUnpaid() const {
    if (PaidMinor > 0)
        throw platform::ApiError<409>{"invoice_paid_readonly",
            "Счёт частично или полностью оплачен. Сначала снимите распределение оплаты в платеже"};
}

std::set<boost::uuids::uuid> Invoice::IncludedCharges() const {
    std::set<boost::uuids::uuid> result;
    if (!Row.Archived)
        for (const auto& charge : Charges)
            result.insert(charge.Id);
    return result;
}

std::vector<boost::uuids::uuid> ChangedCharges(
    const std::set<boost::uuids::uuid>& before, const std::set<boost::uuids::uuid>& after) {
    std::vector<boost::uuids::uuid> result;
    std::set_symmetric_difference(
        before.begin(), before.end(), after.begin(), after.end(), std::back_inserter(result));
    return result;
}
}  // namespace finance::domain
